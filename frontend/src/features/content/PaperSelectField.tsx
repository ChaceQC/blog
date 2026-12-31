import { Check, ChevronDown } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'

export type PaperSelectOption<Value extends string = string> = {
  value: Value
  label: string
  hint?: string
}

type PaperSelectProps<Value extends string> = {
  value: Value
  options: Array<PaperSelectOption<Value>>
  disabled?: boolean
  compact?: boolean
  ariaLabel?: string
  onChange: (value: Value) => void
}

export function PaperSelect<Value extends string>({
  value,
  options,
  disabled = false,
  compact = false,
  ariaLabel,
  onChange,
}: PaperSelectProps<Value>) {
  const listId = useId()
  const boxRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)

  const selectedOption =
    options.find((item) => item.value === value) ?? options[0]

  useEffect(() => {
    if (!open) {
      return
    }
    function handleOutsideClick(event: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    window.addEventListener('mousedown', handleOutsideClick)
    return () => window.removeEventListener('mousedown', handleOutsideClick)
  }, [open])

  return (
    <div
      className={
        compact ? 'paper-select paper-select--compact' : 'paper-select'
      }
      ref={boxRef}
    >
      <button
        aria-controls={listId}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        className={
          open ? 'paper-select__trigger is-open' : 'paper-select__trigger'
        }
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setOpen(false)
          }
        }}
        type="button"
      >
        <span className="paper-select__value">
          {selectedOption?.label ?? ''}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={
            open ? 'paper-select__chevron is-open' : 'paper-select__chevron'
          }
          size={15}
          strokeWidth={1.8}
        />
      </button>

      {open && !disabled ? (
        <ul
          aria-label={ariaLabel}
          className="paper-select__menu"
          id={listId}
          role="listbox"
        >
          {options.map((option) => {
            const isSelected = option.value === value
            return (
              <li
                aria-selected={isSelected}
                key={option.value}
                role="option"
              >
                <button
                  className={
                    isSelected
                      ? 'paper-select__option is-selected'
                      : 'paper-select__option'
                  }
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    onChange(option.value)
                    setOpen(false)
                  }}
                  type="button"
                >
                  <span className="paper-select__option-copy">
                    <strong>{option.label}</strong>
                    {option.hint ? <small>{option.hint}</small> : null}
                  </span>
                  {isSelected ? (
                    <Check size={14} strokeWidth={2} aria-hidden="true" />
                  ) : null}
                </button>
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}

type PaperComboboxProps = {
  id: string
  value: string
  suggestions: string[]
  placeholder?: string
  maxLength?: number
  disabled?: boolean
  ariaLabel?: string
  onChange: (value: string) => void
}

export function PaperCombobox({
  id,
  value,
  suggestions,
  placeholder,
  maxLength,
  disabled = false,
  ariaLabel,
  onChange,
}: PaperComboboxProps) {
  const listId = useId()
  const boxRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)

  const filteredSuggestions = useMemo(() => {
    const keyword = value.trim().toLowerCase()
    if (!keyword) {
      return suggestions
    }
    const matched = suggestions.filter((item) =>
      item.toLowerCase().includes(keyword),
    )
    return matched.length > 0 ? matched : suggestions
  }, [suggestions, value])

  useEffect(() => {
    if (!open) {
      return
    }
    function handleOutsideClick(event: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    window.addEventListener('mousedown', handleOutsideClick)
    return () => window.removeEventListener('mousedown', handleOutsideClick)
  }, [open])

  return (
    <div className="paper-select" ref={boxRef}>
      <div
        className={
          open
            ? 'paper-select__combobox is-open'
            : 'paper-select__combobox'
        }
      >
        <input
          aria-autocomplete="list"
          aria-controls={listId}
          aria-expanded={open}
          autoComplete="off"
          className="paper-select__input"
          disabled={disabled}
          id={id}
          maxLength={maxLength}
          onChange={(event) => {
            onChange(event.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setOpen(false)
            }
          }}
          placeholder={placeholder}
          role="combobox"
          value={value}
        />
        <button
          aria-label={ariaLabel ? `展开${ariaLabel}` : '展开可选项'}
          className="paper-select__toggle"
          disabled={disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setOpen((current) => !current)}
          tabIndex={-1}
          type="button"
        >
          <ChevronDown
            aria-hidden="true"
            className={
              open ? 'paper-select__chevron is-open' : 'paper-select__chevron'
            }
            size={15}
            strokeWidth={1.8}
          />
        </button>
      </div>

      {open && !disabled ? (
        <ul
          aria-label={ariaLabel}
          className="paper-select__menu"
          id={listId}
          role="listbox"
        >
          {filteredSuggestions.map((option) => {
            const isSelected = value.trim() === option
            return (
              <li aria-selected={isSelected} key={option} role="option">
                <button
                  className={
                    isSelected
                      ? 'paper-select__option is-selected'
                      : 'paper-select__option'
                  }
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    onChange(option)
                    setOpen(false)
                  }}
                  type="button"
                >
                  <span className="paper-select__option-copy">
                    <strong>{option}</strong>
                  </span>
                  {isSelected ? (
                    <Check size={14} strokeWidth={2} aria-hidden="true" />
                  ) : null}
                </button>
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}
