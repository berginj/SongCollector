import { useEffect, useRef } from 'react';

export function Loading({ label = 'Loading…' }: { label?: string }) { return <div className="status" role="status"><span className="spinner" />{label}</div>; }
export function ErrorMessage({ message, focus = false }: { message: string; focus?: boolean }) {
  const alert = useRef<HTMLDivElement>(null);
  useEffect(() => { if (focus) alert.current?.focus(); }, [focus, message]);
  return <div className="alert error" role="alert" ref={alert} tabIndex={focus ? -1 : undefined}>{message}</div>;
}
