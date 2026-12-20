import { useEffect, useId, useState, type FormEvent } from 'react'
import {
  CameraShown,
  CheckResult,
  adminCameraPhotoPath,
  type AdminCamera,
  type CameraAccount,
  type ClipCheck,
  type SignInCheck,
} from '../../../shared/cameras'
import { api, messageOf } from '../../api'
import { useNow } from '../../useNow'
import { AboutThis, AdminSection } from './AdminSection'
import { AdminSectionId } from './sectionKey'
import { TrackCamerasWords } from './trackCamerasWords'

/**
 * One camera on one line (user, 2026-12-18): its photo small (tap for it
 * bigger), its name and when the photo was taken, and three buttons for
 * where it shows. A camera that's off keeps an empty spot for its photo,
 * so every line stays lined up.
 */
function CameraRow({
  camera,
  busy,
  onShow,
}: {
  camera: AdminCamera
  busy: boolean
  onShow: (shown: CameraShown) => void
}) {
  const now = useNow()
  const [big, setBig] = useState(false)
  const photo =
    camera.shown !== CameraShown.OFF && camera.hasPhoto
      ? adminCameraPhotoPath(camera.id, camera.takenAt)
      : null
  return (
    <li className="cameras__camera">
      {photo ? (
        <button
          type="button"
          className="cameras__thumb"
          aria-label={TrackCamerasWords.bigger(camera.name)}
          aria-expanded={big}
          onClick={() => setBig(!big)}
        >
          <img
            className="cameras__photo"
            src={photo}
            alt={`The ${camera.name} camera's photo`}
            loading="lazy"
          />
        </button>
      ) : (
        <span className="cameras__thumb cameras__thumb--none" />
      )}
      <div className="cameras__about">
        <span className="cameras__name">{camera.name}</span>
        {camera.shown !== CameraShown.OFF && (
          <span className="cameras__when">
            {!camera.hasPhoto
              ? TrackCamerasWords.NO_PHOTO
              : camera.takenAt
                ? TrackCamerasWords.taken(camera.takenAt, now)
                : TrackCamerasWords.NO_TIME}
          </span>
        )}
      </div>
      <div
        role="radiogroup"
        aria-label={TrackCamerasWords.shownFor(camera.name)}
        className="cameras__shown"
      >
        {Object.values(CameraShown).map((shown) => (
          <label key={shown} className="cameras__choice">
            <input
              type="radio"
              name={`shown-${camera.id}`}
              value={shown}
              checked={camera.shown === shown}
              disabled={busy}
              onChange={() => onShow(shown)}
            />
            <span>{TrackCamerasWords.SHOWN_WORDS[shown]}</span>
          </label>
        ))}
      </div>
      {photo && big && (
        <img
          className="cameras__photo cameras__photo--big"
          src={photo}
          alt=""
        />
      )}
    </li>
  )
}

/**
 * The track cameras (user, 2026-12-17; PLAN D45): the Blink sign-in, and
 * where each camera's photo shows.
 */
export function TrackCameras() {
  const emailId = useId()
  const passwordId = useId()
  const codeId = useId()
  const addressId = useId()
  const [account, setAccount] = useState<CameraAccount | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  // The browser sign-in (user, 2026-12-18): Blink's link, the line pasted
  // back from the console, and what the check found.
  const [link, setLink] = useState<string | null>(null)
  const [pasted, setPasted] = useState('')
  const [check, setCheck] = useState<SignInCheck | null>(null)
  const [clipCheck, setClipCheck] = useState<ClipCheck | null>(null)
  const now = useNow()

  useEffect(() => {
    let current = true
    api.cameras().then(
      (got) => current && setAccount(got),
      (e) => current && setProblem(messageOf(e)),
    )
    return () => {
      current = false
    }
  }, [])

  /** One step with Blink: what it says back, or why not. */
  async function step(saying: string, run: () => Promise<CameraAccount>) {
    setBusy(saying)
    setProblem(null)
    try {
      setAccount(await run())
      return true
    } catch (e) {
      setProblem(messageOf(e))
      // Where things stand now: a timed-out code or an ended sign-in shows
      // the sign-in form again.
      await api.cameras().then(setAccount, () => {})
      return false
    } finally {
      setBusy(null)
    }
  }

  async function signIn(e: FormEvent) {
    e.preventDefault()
    const sent = password
    // Gone from the page whatever Blink says.
    setPassword('')
    await step(TrackCamerasWords.SIGNING_IN, () => api.blinkSignIn(email, sent))
  }

  async function finish(e: FormEvent) {
    e.preventDefault()
    if (await step(TrackCamerasWords.SIGNING_IN, () => api.blinkCode(code)))
      setCode('')
  }

  async function getLink() {
    setBusy(TrackCamerasWords.GET_LINK)
    setProblem(null)
    setCheck(null)
    try {
      setLink((await api.blinkBrowserLink()).address)
    } catch (e) {
      setProblem(messageOf(e))
    } finally {
      setBusy(null)
    }
  }

  async function finishInBrowser(e: FormEvent) {
    e.preventDefault()
    setCheck(null)
    const done = await step(TrackCamerasWords.SIGNING_IN, async () => {
      const { account: signedIn, check: found } =
        await api.blinkBrowserAddress(pasted)
      setCheck(found)
      return signedIn
    })
    if (done) {
      setPasted('')
      setLink(null)
    }
  }

  /** Checks Blink lets the site get clips and their alert setting (D47). */
  async function checkClips() {
    setBusy(TrackCamerasWords.CHECKING_CLIPS)
    setProblem(null)
    setClipCheck(null)
    try {
      setClipCheck(await api.checkClips())
    } catch (e) {
      setProblem(messageOf(e))
      // An ended sign-in shows the sign-in form again.
      await api.cameras().then(setAccount, () => {})
    } finally {
      setBusy(null)
    }
  }

  /** Signing out (or starting over) forgets the link and the last check. */
  async function signOut() {
    setLink(null)
    setCheck(null)
    setClipCheck(null)
    await step('', () => api.blinkSignOut())
  }

  /** Sets where a camera shows; one just turned on gets its photo now. */
  async function show(camera: AdminCamera, shown: CameraShown) {
    const set = await step('', () => api.showCamera(camera.id, shown))
    if (set && shown !== CameraShown.OFF && !camera.hasPhoto)
      await step(TrackCamerasWords.READING, () => api.readCameras())
  }

  // What it says closed: whether photos are coming, and if not, why.
  const summary =
    account === null
      ? (problem ?? TrackCamerasWords.LOADING)
      : account.needsCode
        ? TrackCamerasWords.CODE_ABOUT
        : !account.signedIn
          ? account.refused
            ? TrackCamerasWords.REFUSED
            : TrackCamerasWords.SIGNED_OUT
          : TrackCamerasWords.read(account.readAt, now)

  return (
    <AdminSection
      id={AdminSectionId.TRACK_CAMERAS}
      title={TrackCamerasWords.HEADING}
      summary={summary}
      className="cameras"
    >
      {check && (
        <ul role="status" className="cameras__check">
          <li>{TrackCamerasWords.renewal(check.renewal)}</li>
          <li>
            {TrackCamerasWords.cameraList(check.cameras, check.cameraCount)}
          </li>
        </ul>
      )}
      {account === null ? (
        <p className="admin-card__note">
          {problem ?? TrackCamerasWords.LOADING}
        </p>
      ) : account.needsCode ? (
        <form className="cameras__form" onSubmit={(e) => void finish(e)}>
          <p className="admin-card__note">{TrackCamerasWords.CODE_ABOUT}</p>
          <label htmlFor={codeId} className="cameras__label">
            {TrackCamerasWords.CODE}
          </label>
          <input
            id={codeId}
            className="cameras__field"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            required
          />
          <button
            type="submit"
            className="button button--plate"
            disabled={busy !== null}
          >
            {busy || TrackCamerasWords.FINISH}
          </button>
          <button
            type="button"
            className="button button--quiet"
            disabled={busy !== null}
            onClick={() => void signOut()}
          >
            {TrackCamerasWords.START_OVER}
          </button>
        </form>
      ) : !account.signedIn ? (
        <>
          {account.refused && (
            <p className="cameras__problem">{TrackCamerasWords.REFUSED}</p>
          )}
          <h3 className="admin-card__title">
            {TrackCamerasWords.BROWSER_HEADING}
          </h3>
          <p className="admin-card__note">{TrackCamerasWords.BROWSER_ABOUT}</p>
          <ol className="cameras__steps">
            {TrackCamerasWords.BROWSER_STEPS.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ol>
          {/* Always here: a link that's too old or used needs a new one. */}
          <button
            type="button"
            className={`button ${link === null ? 'button--plate' : 'button--quiet'}`}
            disabled={busy !== null}
            onClick={() => void getLink()}
          >
            {link === null
              ? TrackCamerasWords.GET_LINK
              : TrackCamerasWords.NEW_LINK}
          </button>
          {link !== null && (
            <form
              className="cameras__form"
              onSubmit={(e) => void finishInBrowser(e)}
            >
              <a href={link} target="_blank" rel="noreferrer noopener">
                {TrackCamerasWords.LINK}
              </a>
              <label htmlFor={addressId} className="cameras__label">
                {TrackCamerasWords.ADDRESS}
              </label>
              <textarea
                id={addressId}
                className="cameras__field"
                rows={3}
                spellCheck={false}
                autoComplete="off"
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                required
              />
              <button
                type="submit"
                className="button button--plate"
                disabled={busy !== null}
              >
                {busy || TrackCamerasWords.BROWSER_FINISH}
              </button>
            </form>
          )}
          <h3 className="admin-card__title">
            {TrackCamerasWords.PASSWORD_HEADING}
          </h3>
          <form className="cameras__form" onSubmit={(e) => void signIn(e)}>
            <p className="admin-card__note">
              {TrackCamerasWords.SIGN_IN_ABOUT}
            </p>
            <label htmlFor={emailId} className="cameras__label">
              {TrackCamerasWords.EMAIL}
            </label>
            <input
              id={emailId}
              className="cameras__field"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <label htmlFor={passwordId} className="cameras__label">
              {TrackCamerasWords.PASSWORD}
            </label>
            <input
              id={passwordId}
              className="cameras__field"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button
              type="submit"
              className="button button--plate"
              disabled={busy !== null}
            >
              {busy || TrackCamerasWords.SIGN_IN}
            </button>
          </form>
        </>
      ) : (
        <>
          <p className="admin-card__note">{TrackCamerasWords.FACES}</p>
          <p className="admin-card__note">
            {TrackCamerasWords.read(account.readAt, now)}
          </p>
          <div className="cameras__actions">
            <button
              type="button"
              className="button button--quiet"
              disabled={busy !== null}
              onClick={() =>
                void step(TrackCamerasWords.READING, () => api.readCameras())
              }
            >
              {busy === TrackCamerasWords.READING
                ? busy
                : TrackCamerasWords.READ_NOW}
            </button>
            <button
              type="button"
              className="button button--quiet"
              disabled={busy !== null}
              onClick={() => void checkClips()}
            >
              {busy === TrackCamerasWords.CHECKING_CLIPS
                ? busy
                : TrackCamerasWords.CHECK_CLIPS}
            </button>
            <button
              type="button"
              className="button button--quiet"
              disabled={busy !== null}
              onClick={() => void signOut()}
            >
              {TrackCamerasWords.SIGN_OUT}
            </button>
          </div>
          {clipCheck && (
            <ul
              role="status"
              aria-label={TrackCamerasWords.CLIP_CHECK}
              className="cameras__check"
            >
              {clipCheck.renewal !== null && (
                <li>{TrackCamerasWords.renewal(clipCheck.renewal)}</li>
              )}
              {clipCheck.settings !== null && (
                <>
                  <li>
                    {TrackCamerasWords.clipSettings(
                      clipCheck.settings,
                      clipCheck.settingNames,
                    )}
                  </li>
                  <li>{TrackCamerasWords.clipChange(clipCheck.change)}</li>
                </>
              )}
              {clipCheck.clips !== null && (
                <li>
                  {TrackCamerasWords.clipList(
                    clipCheck.clips,
                    clipCheck.clipCount,
                  )}
                </li>
              )}
              {clipCheck.newest.map((clip) => (
                <li key={`${clip.camera} ${clip.createdAt}`}>
                  {TrackCamerasWords.clipAbout(clip, now)}
                </li>
              ))}
              {clipCheck.clips === CheckResult.WORKED && (
                <li>
                  {TrackCamerasWords.clipDownload(
                    clipCheck.download,
                    clipCheck.clipBytes,
                  )}
                </li>
              )}
            </ul>
          )}
          {account.cameras.length === 0 ? (
            <p className="admin-card__note">{TrackCamerasWords.NONE}</p>
          ) : (
            <ul className="cameras__list">
              {account.cameras.map((camera) => (
                <CameraRow
                  key={camera.id}
                  camera={camera}
                  busy={busy !== null}
                  onShow={(shown) => void show(camera, shown)}
                />
              ))}
            </ul>
          )}
        </>
      )}
      {account !== null && problem && (
        <p role="alert" className="cameras__problem">
          {problem}
        </p>
      )}
      <AboutThis>{TrackCamerasWords.ABOUT}</AboutThis>
    </AdminSection>
  )
}
