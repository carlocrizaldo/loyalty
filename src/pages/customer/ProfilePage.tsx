import * as React from 'react'
import { Bell, KeyRound, QrCode, RefreshCw, ShieldAlert, Smartphone, UserRound } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { api } from '@/lib/api'
import { friendlyError } from '@/lib/errors'
import { PageHeading } from '@/components/AppShell'
import { QRCodeImage } from '@/components/QRCode'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Field,
  Input,
  LoadingBlock,
  Modal,
  Switch,
} from '@/components/ui'
import { formatDate } from '@/lib/utils'
import {
  isIosNeedsInstall,
  pushSupported,
  readExistingSubscription,
  subscribeToPush,
  unsubscribeFromPush,
} from '@/lib/push'

export function ProfilePage() {
  const { dashboard, refresh, signOut } = useAuth()
  const [fullName, setFullName] = React.useState('')
  const [phone, setPhone] = React.useState('')
  const [savingProfile, setSavingProfile] = React.useState(false)
  const [profileMsg, setProfileMsg] = React.useState<string | null>(null)
  const [profileErr, setProfileErr] = React.useState<string | null>(null)

  const [loyaltyEnabled, setLoyaltyEnabled] = React.useState(true)
  const [promoEnabled, setPromoEnabled] = React.useState(false)
  const [savingPrefs, setSavingPrefs] = React.useState(false)
  const [prefsMsg, setPrefsMsg] = React.useState<string | null>(null)
  const [prefsErr, setPrefsErr] = React.useState<string | null>(null)

  const [pushBusy, setPushBusy] = React.useState(false)
  const [pushMsg, setPushMsg] = React.useState<string | null>(null)
  const [pushErr, setPushErr] = React.useState<string | null>(null)
  const [hasSubscription, setHasSubscription] = React.useState(false)

  const [regenBusy, setRegenBusy] = React.useState(false)
  const [regenErr, setRegenErr] = React.useState<string | null>(null)

  const [deleteOpen, setDeleteOpen] = React.useState(false)
  const [deleting, setDeleting] = React.useState(false)
  const [deleteErr, setDeleteErr] = React.useState<string | null>(null)

  const customer = dashboard?.customer

  React.useEffect(() => {
    if (!customer) return
    setFullName(customer.full_name)
    setPhone(customer.phone ?? '')
  }, [customer])

  React.useEffect(() => {
    if (!dashboard) return
    setLoyaltyEnabled(dashboard.preferences.loyalty_notifications_enabled)
    setPromoEnabled(dashboard.preferences.promotional_notifications_enabled)
  }, [dashboard])

  React.useEffect(() => {
    let cancelled = false
    readExistingSubscription()
      .then((sub) => {
        if (!cancelled) setHasSubscription(Boolean(sub))
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  if (!dashboard || !customer) return <LoadingBlock label="Loading profile…" />

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault()
    setSavingProfile(true)
    setProfileMsg(null)
    setProfileErr(null)
    try {
      await api.updateMyProfile(fullName.trim(), phone.trim() ? phone.trim() : null)
      await refresh()
      setProfileMsg('Profile saved.')
    } catch (error) {
      setProfileErr(friendlyError(error))
    } finally {
      setSavingProfile(false)
    }
  }

  const regenerate = async () => {
    setRegenBusy(true)
    setRegenErr(null)
    try {
      await api.regenerateMyQrToken()
      await refresh()
      setProfileMsg('Your QR code was refreshed.')
    } catch (error) {
      setRegenErr(friendlyError(error))
    } finally {
      setRegenBusy(false)
    }
  }

  const savePrefs = async (loyalty: boolean, promo: boolean) => {
    setLoyaltyEnabled(loyalty)
    setPromoEnabled(promo)
    setSavingPrefs(true)
    setPrefsMsg(null)
    setPrefsErr(null)
    try {
      await api.updateNotificationPreferences(loyalty, promo)
      await refresh()
      setPrefsMsg('Notification preferences saved.')
    } catch (error) {
      setPrefsErr(friendlyError(error))
      setLoyaltyEnabled(dashboard.preferences.loyalty_notifications_enabled)
      setPromoEnabled(dashboard.preferences.promotional_notifications_enabled)
    } finally {
      setSavingPrefs(false)
    }
  }

  const enablePush = async () => {
    setPushBusy(true)
    setPushMsg(null)
    setPushErr(null)
    try {
      const sub = await subscribeToPush()
      await api.savePushSubscription(sub.endpoint, sub.p256dh, sub.auth, navigator.userAgent)
      setHasSubscription(true)
      await refresh()
      setPushMsg('Push notifications are on for this device.')
    } catch (error) {
      const code = (error as Error)?.message
      if (code === 'PUSH_NOT_CONFIGURED') {
        setPushErr('Push notifications are not configured for this deployment (missing VAPID public key).')
      } else if (code === 'PUSH_DENIED') {
        setPushErr('Notification permission was denied. Enable notifications for this site in your browser settings.')
      } else if (code === 'PUSH_UNSUPPORTED') {
        setPushErr('This browser does not support push notifications.')
      } else {
        setPushErr(friendlyError(error))
      }
    } finally {
      setPushBusy(false)
    }
  }

  const disablePush = async () => {
    setPushBusy(true)
    setPushMsg(null)
    setPushErr(null)
    try {
      const endpoint = await unsubscribeFromPush()
      const existing = await readExistingSubscription()
      if (endpoint) await api.removePushSubscription(endpoint)
      if (existing?.endpoint) await api.removePushSubscription(existing.endpoint)
      setHasSubscription(false)
      await refresh()
      setPushMsg('Push notifications are off for this device.')
    } catch (error) {
      setPushErr(friendlyError(error))
    } finally {
      setPushBusy(false)
    }
  }

  const confirmDelete = async () => {
    setDeleting(true)
    setDeleteErr(null)
    try {
      await api.deleteMyAccount()
      await signOut()
    } catch (error) {
      setDeleteErr(friendlyError(error))
      setDeleting(false)
    }
  }

  const deviceNote = isIosNeedsInstall()
    ? 'On iPhone and iPad, push notifications work only after you add this app to your Home Screen.'
    : ''

  return (
    <div className="space-y-5">
      <PageHeading title="Profile & settings" description="Manage your details, QR code and notifications." />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserRound className="h-5 w-5" aria-hidden />
            Your details
          </CardTitle>
          <CardDescription>
            Member since {formatDate(customer.created_at)} · Customer code{' '}
            <span className="font-mono font-semibold">{customer.customer_code}</span>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="grid gap-4 sm:grid-cols-2" onSubmit={saveProfile}>
            <Field label="Full name" htmlFor="profile-name">
              <Input
                id="profile-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                autoComplete="name"
                required
              />
            </Field>
            <Field label="Mobile number" htmlFor="profile-phone" hint="Used if you need help at the counter.">
              <Input
                id="profile-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                autoComplete="tel"
                inputMode="tel"
              />
            </Field>
            <Field label="Email" htmlFor="profile-email" hint="Contact staff if you need your sign-in email changed.">
              <Input id="profile-email" value={customer.email ?? ''} readOnly disabled />
            </Field>
            <div className="flex items-end">
              <Button type="submit" loading={savingProfile}>
                Save changes
              </Button>
            </div>
          </form>
          {profileMsg ? <Alert tone="success" className="mt-4">{profileMsg}</Alert> : null}
          {profileErr ? <Alert tone="error" className="mt-4">{profileErr}</Alert> : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <QrCode className="h-5 w-5" aria-hidden />
            Your QR code
          </CardTitle>
          <CardDescription>
            Refreshing replaces your QR code immediately. The old code will stop working.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col items-center gap-4 sm:flex-row">
          <div className="rounded-xl border border-coffee-200 bg-white p-3">
            <QRCodeImage value={customer.qr_token} size={150} alt="Your loyalty QR code" />
          </div>
          <div className="space-y-2">
            <Badge tone="brand">{customer.status === 'ACTIVE' ? 'Active member' : customer.status}</Badge>
            <p className="text-sm text-coffee-700">
              Show this code to the cashier before you pay so your stamp is added.
            </p>
            <Button variant="outline" onClick={regenerate} loading={regenBusy}>
              <RefreshCw className="h-4 w-4" aria-hidden />
              Refresh QR code
            </Button>
            {regenErr ? <Alert tone="error">{regenErr}</Alert> : null}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bell className="h-5 w-5" aria-hidden />
            Notifications
          </CardTitle>
          <CardDescription>Choose what updates you receive about your loyalty account.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-coffee-900">Loyalty updates</p>
              <p className="text-xs text-muted-foreground">
                Stamp confirmations, new rewards and reward expiry reminders.
              </p>
            </div>
            <Switch
              checked={loyaltyEnabled}
              disabled={savingPrefs}
              onCheckedChange={(next) => void savePrefs(next, promoEnabled)}
            />
          </div>
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-coffee-900">Promotions & announcements</p>
              <p className="text-xs text-muted-foreground">Seasonal offers and branch announcements.</p>
            </div>
            <Switch
              checked={promoEnabled}
              disabled={savingPrefs}
              onCheckedChange={(next) => void savePrefs(loyaltyEnabled, next)}
            />
          </div>
          {prefsMsg ? <Alert tone="success">{prefsMsg}</Alert> : null}
          {prefsErr ? <Alert tone="error">{prefsErr}</Alert> : null}

          <div className="border-t border-coffee-100 pt-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-coffee-900">
              <Smartphone className="h-4 w-4" aria-hidden />
              Push notifications on this device
            </p>
            {deviceNote ? <p className="mt-1 text-xs text-amber-800">{deviceNote}</p> : null}
            {!pushSupported() ? (
              <p className="mt-1 text-xs text-muted-foreground">This browser does not support push notifications.</p>
            ) : (
              <div className="mt-2 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  {hasSubscription ? (
                    <Button variant="outline" size="sm" onClick={disablePush} loading={pushBusy}>
                      Turn off on this device
                    </Button>
                  ) : (
                    <Button size="sm" onClick={enablePush} loading={pushBusy}>
                      Turn on push notifications
                    </Button>
                  )}
                  <Badge tone={dashboard.preferences.push_enabled ? 'success' : 'neutral'}>
                    {dashboard.preferences.push_enabled ? 'Enabled on account' : 'Not enabled'}
                  </Badge>
                </div>
                {pushMsg ? <Alert tone="success">{pushMsg}</Alert> : null}
                {pushErr ? <Alert tone="error">{pushErr}</Alert> : null}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="border-red-200">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-red-800">
            <ShieldAlert className="h-5 w-5" aria-hidden />
            Delete my account
          </CardTitle>
          <CardDescription>
            Your profile is removed and remaining stamps and rewards can no longer be used. This cannot be undone.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="destructive" onClick={() => setDeleteOpen(true)}>
            <KeyRound className="h-4 w-4" aria-hidden />
            Delete my account
          </Button>
        </CardContent>
      </Card>

      <Modal
        open={deleteOpen}
        onClose={() => {
          if (!deleting) setDeleteOpen(false)
        }}
        title="Delete your account?"
        footer={
          <>
            <Button variant="outline" onClick={() => setDeleteOpen(false)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={confirmDelete} loading={deleting}>
              Yes, delete my account
            </Button>
          </>
        }
      >
        <p className="text-sm text-coffee-800">
          This removes your customer profile and signs you out. Any stamps you have collected and rewards you have not
          yet claimed will be lost.
        </p>
        {deleteErr ? <Alert tone="error">{deleteErr}</Alert> : null}
      </Modal>
    </div>
  )
}
