import styles from "./Switch.module.css";

interface Props<T extends string> {
  label: string;
  options: [value: T, text: string][];
  value: T;
  onChange: (value: T) => void;
}

export function Switch<T extends string>({ label, options, value, onChange }: Props<T>) {
  return (
    <div className={styles.switch} role="group" aria-label={label}>
      {options.map(([option, text]) => (
        <button key={option} aria-pressed={option === value} onClick={() => onChange(option)}>
          {text}
        </button>
      ))}
    </div>
  );
}
