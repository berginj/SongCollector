import { useId, type Ref } from 'react';

export function TeamEntry({ name, onChange, onSubmit, action, inputRef }: {
  name: string; onChange: (value: string) => void; onSubmit: (slug: string) => void; action: string;
  inputRef?: Ref<HTMLInputElement>;
}) {
  const id = useId();
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const invalid = Boolean(name && !slug);

  return <form className="team-entry" onSubmit={(event) => {
    event.preventDefault();
    if (slug) onSubmit(slug);
  }}>
    <label htmlFor={id}>Team short name</label>
    <div className="team-controls">
      <input id={id} ref={inputRef} value={name} onChange={(event) => onChange(event.target.value)}
        placeholder="e.g. arlington-sage-12u" autoCapitalize="none" spellCheck={false} required
        aria-invalid={invalid} aria-describedby={invalid ? `${id}-error` : undefined} />
      <button className="button primary" disabled={invalid}>{action}<span aria-hidden="true">→</span></button>
    </div>
    {invalid && <span role="alert" id={`${id}-error`}>Enter a team name with letters or numbers.</span>}
  </form>;
}
