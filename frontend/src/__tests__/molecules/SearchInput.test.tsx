import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  SearchInput,
  parseSearch,
  type SearchInputParsed,
} from "../../molecules/SearchInput";

function ControlledHarness({
  onChange,
}: {
  onChange: (parsed: SearchInputParsed) => void;
}) {
  const [value, setValue] = useState("");
  return (
    <SearchInput
      value={value}
      onChange={(parsed) => {
        setValue(parsed.raw);
        onChange(parsed);
      }}
    />
  );
}

describe("parseSearch", () => {
  it("classifies a canonical UUID as kind=uuid", () => {
    const uuid = "7f8e9d2a-1111-2222-3333-444455556666";
    expect(parseSearch(uuid).parsed).toEqual({ kind: "uuid", value: uuid });
  });

  it("classifies arbitrary strings as kind=text", () => {
    expect(parseSearch("invoice.paid").parsed).toEqual({
      kind: "text",
      value: "invoice.paid",
    });
  });

  it("trims whitespace around a UUID", () => {
    const uuid = "7f8e9d2a-1111-2222-3333-444455556666";
    expect(parseSearch(`  ${uuid}  `).parsed).toEqual({
      kind: "uuid",
      value: uuid,
    });
  });

  it("rejects cor_/evt_/run_ prefixes (no prefix magic)", () => {
    expect(parseSearch("cor_abc123").parsed.kind).toBe("text");
    expect(parseSearch("evt_abc123").parsed.kind).toBe("text");
    expect(parseSearch("run_abc123").parsed.kind).toBe("text");
  });
});

describe("SearchInput", () => {
  it("fires onChange with kind=uuid when a UUID is typed", async () => {
    const onChange = vi.fn();
    const uuid = "7f8e9d2a-1111-2222-3333-444455556666";
    render(<ControlledHarness onChange={onChange} />);
    await userEvent.type(screen.getByRole("searchbox"), uuid);
    const lastCall = onChange.mock.calls.at(-1);
    expect(lastCall?.[0].parsed.kind).toBe("uuid");
    expect(lastCall?.[0].parsed.value).toBe(uuid);
  });

  it("fires onChange with kind=text for free-form input", async () => {
    const onChange = vi.fn();
    render(<ControlledHarness onChange={onChange} />);
    await userEvent.type(screen.getByRole("searchbox"), "invoice");
    const lastCall = onChange.mock.calls.at(-1);
    expect(lastCall?.[0].parsed.kind).toBe("text");
    expect(lastCall?.[0].parsed.value).toBe("invoice");
  });
});
