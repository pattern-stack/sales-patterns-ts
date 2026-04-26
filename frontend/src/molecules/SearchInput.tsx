import { cn, Input } from "@pattern-stack/frontend-patterns";
import type { ChangeEvent } from "react";

export type SearchInputKind = "uuid" | "text";

export interface SearchInputParsed {
  raw: string;
  parsed: { kind: SearchInputKind; value: string };
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseSearch(raw: string): SearchInputParsed {
  const trimmed = raw.trim();
  if (UUID_RE.test(trimmed)) {
    return { raw, parsed: { kind: "uuid", value: trimmed } };
  }
  return { raw, parsed: { kind: "text", value: trimmed } };
}

export interface SearchInputProps {
  value: string;
  onChange: (next: SearchInputParsed) => void;
  placeholder?: string;
  className?: string;
}

export function SearchInput({
  value,
  onChange,
  placeholder = "Search or paste a correlation UUID…",
  className,
}: SearchInputProps) {
  const handle = (e: ChangeEvent<HTMLInputElement>) => {
    onChange(parseSearch(e.target.value));
  };

  return (
    <Input
      type="search"
      value={value}
      onChange={handle}
      placeholder={placeholder}
      aria-label="Search events or paste correlation id"
      // TODO(phase-2-followup): align font-size with --fz-small token
      className={cn("font-mono text-sm", className)}
    />
  );
}
