import { useEffect, useRef, useState } from 'react'
import squareCover from '../../minigame/assets/share-moments.png'

interface ShareGameProps {
  opener: HTMLButtonElement
  onClose: () => void
}

const modes = {
  link: {
    label: '链接卡片',
    src: import.meta.env.BASE_URL + 'share-social.jpg',
    alt: '气泡星星链接分享封面',
  },
  poster: {
    label: '竖版海报',
    src: import.meta.env.BASE_URL + 'share-poster.jpg',
    alt: '带游戏二维码的四叶草海报',
  },
  square: { label: '方形封面', src: squareCover, alt: '气泡星星四叶草方形封面' },
}
type Mode = keyof typeof modes

// Prepare the file before the tap so the system sheet opens during user activation.
function useShareFile(src: string, name: string) {
  const [ready, setReady] = useState<File | null>(null)
  useEffect(() => {
    if (!name || typeof navigator.canShare !== 'function' || typeof navigator.share !== 'function')
      return
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch(src, { signal: controller.signal })
        if (!response.ok) return
        const blob = await response.blob()
        if (!blob.type.startsWith('image/')) return
        const file = new File([blob], name, { type: blob.type })
        if (!controller.signal.aborted && navigator.canShare({ files: [file] })) setReady(file)
      } catch {
        // The download link stays available when the browser cannot share files.
      }
    }
    void load()
    return () => controller.abort()
  }, [src, name])
  return ready?.name === name ? ready : null
}

export function ShareGame({ opener, onClose }: ShareGameProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [mode, setMode] = useState<Mode>('link')
  const [notice, setNotice] = useState('')
  const [manual, setManual] = useState('')
  const url =
    document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ??
    new URL(import.meta.env.BASE_URL, location.origin).href
  const title =
    document.querySelector<HTMLMetaElement>('meta[property="og:title"]')?.content ?? '气泡星星'
  const text =
    document.querySelector<HTMLMetaElement>('meta[property="og:description"]')?.content ?? ''
  const caption = [title, text, url].join('\n')
  const { src, label, alt } = modes[mode]
  const linkMode = mode === 'link'
  const name = linkMode ? '' : '气泡星星-' + label + (mode === 'poster' ? '.jpg' : '.png')
  const file = useShareFile(src, name)
  const nativeLink = linkMode && typeof navigator.share === 'function'

  useEffect(() => {
    const node = dialog.current
    if (!node) return
    if (typeof node.showModal === 'function') node.showModal()
    else node.setAttribute('open', '')
    return () => {
      node.close?.()
      opener.focus({ preventScroll: true })
    }
  }, [opener])

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setManual('')
      setNotice(value === url ? '游戏链接已复制' : '文案和链接已复制')
    } catch {
      setManual(value)
      setNotice('请长按或选中下方内容复制')
    }
  }

  const share = async (data: ShareData) => {
    try {
      await navigator.share(data)
      onClose()
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return
      setNotice(linkMode ? '系统分享不可用，请复制游戏链接' : '图片分享不可用，请保存图片后发送')
    }
  }

  return (
    <dialog className="share-dialog" ref={dialog} aria-labelledby="share-title" onCancel={onClose}>
      <header>
        <h2 id="share-title">分享游戏</h2>
        <button type="button" aria-label="关闭分享" onClick={onClose}>
          ×
        </button>
      </header>
      <div className="share-options" role="group" aria-label="分享形式">
        {(Object.keys(modes) as Mode[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={mode === key}
            onClick={() => {
              setMode(key)
              setManual('')
              setNotice('')
            }}
          >
            {modes[key].label}
          </button>
        ))}
      </div>
      <div className={'share-preview share-preview--' + mode}>
        <img key={src} src={src} alt={alt} />
        {linkMode && (
          <div>
            <strong>{title}</strong>
            <p>{text}</p>
          </div>
        )}
      </div>
      <div className="share-actions">
        {nativeLink && (
          <button type="button" onClick={() => void share({ title, text, url })}>
            分享链接
          </button>
        )}
        {file && (
          <button type="button" onClick={() => void share({ files: [file] })}>
            分享图片
          </button>
        )}
        {linkMode ? (
          <button type="button" aria-label="复制游戏链接" onClick={() => void copy(url)}>
            复制链接
          </button>
        ) : (
          <a href={src} download={name}>
            保存图片
          </a>
        )}
        <button type="button" onClick={() => void copy(caption)}>
          复制文案和链接
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}
      {manual && (
        <textarea
          aria-label={manual === url ? '游戏链接' : '发布文案和链接'}
          readOnly
          rows={manual === url ? 2 : 5}
          value={manual}
          onFocus={(event) => event.currentTarget.select()}
        />
      )}
    </dialog>
  )
}
