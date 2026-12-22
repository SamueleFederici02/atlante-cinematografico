import { useState, type CSSProperties, type ReactNode } from "react";

/** Lato della griglia dei fogli di locandine. */
const SHEET = 6;

interface Props {
  /** Indirizzo di un'immagine, oppure "foglio.webp#12": la tredicesima locandina di un foglio. */
  url?: string;
  className?: string;
  /** Cosa mostrare se la locandina manca o non si carica. */
  fallback?: ReactNode;
}

/** Decorativa: il titolo del film è sempre scritto accanto. */
export function Poster({ url, className, fallback = null }: Props) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) return fallback;

  const [file, cell] = url.split("#");
  if (cell === undefined) return <img className={className} src={url} alt="" onError={() => setFailed(true)} />;

  const position = (index: number) => `${(index / (SHEET - 1)) * 100}%`;
  const style: CSSProperties = {
    backgroundImage: `url("${file}")`,
    backgroundSize: `${SHEET * 100}%`,
    backgroundPosition: `${position(Number(cell) % SHEET)} ${position(Math.floor(Number(cell) / SHEET))}`,
  };
  return <div className={className} style={style} />;
}
