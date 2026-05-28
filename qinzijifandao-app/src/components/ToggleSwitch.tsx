interface ToggleSwitchProps {
  checked: boolean
  onChange: () => void
  accentColor?: string
  className?: string
}

export default function ToggleSwitch({checked, onChange, accentColor = '#FF8C42', className = ''}: ToggleSwitchProps) {
  return (
    <div
      className={`w-14 h-8 rounded-full flex items-center transition px-1 cursor-pointer ${className}`}
      style={{background: checked ? accentColor : '#d1d5db'}}
      onClick={onChange}
    >
      <div
        className={`w-6 h-6 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-6' : ''}`}
      />
    </div>
  )
}
