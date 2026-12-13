/* eslint-disable react-refresh/only-export-components -- 共享原子：Provider 与 hook 同文件 */
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'

/* -------------------------------------------------------------------------
   共享 UI 原子：Toast / 分段控件 / 骨架屏
   直接挂在 features 下，图谱页与外壳都可引用，不构成跨 feature 依赖。
   ------------------------------------------------------------------------- */

type ToastTone = 'ok' | 'error'
type ToastItem = { id: number; text: string; tone: ToastTone }

const ToastContext = createContext<(text: string, tone?: ToastTone) => void>(() => {})

export function useToast() {
  return useContext(ToastContext)
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const seq = useRef(0)
  const push = useCallback((text: string, tone: ToastTone = 'ok') => {
    const id = ++seq.current
    setItems((list) => [...list.slice(-2), { id, text, tone }])
    window.setTimeout(() => {
      setItems((list) => list.filter((item) => item.id !== id))
    }, 2600)
  }, [])
  return (
    <ToastContext.Provider value={push}>
      {children}
      {items.length > 0 && (
        <div className="toast-stack" aria-live="polite">
          {items.map((item) => (
            <div key={item.id} className={`toast toast-${item.tone}`}>
              {item.text}
            </div>
          ))}
        </div>
      )}
    </ToastContext.Provider>
  )
}

export interface SegmentedOption<T extends string> {
  value: T
  label: string
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: readonly SegmentedOption<T>[]
  onChange: (value: T) => void
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            className={active ? 'segmented-item is-active' : 'segmented-item'}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

export function Skeleton({
  rows = 3,
  label = '正在读取本机数据',
}: {
  rows?: number
  label?: string
}) {
  const widths = useMemo(
    () => Array.from({ length: rows }, (_, index) => `${100 - (index % 3) * 16}%`),
    [rows],
  )
  return (
    <div className="skeleton" role="status" aria-label={label}>
      {widths.map((width, index) => (
        <span key={index} className="skeleton-row" style={{ width }} />
      ))}
    </div>
  )
}
