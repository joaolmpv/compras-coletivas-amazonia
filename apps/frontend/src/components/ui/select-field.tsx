"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// Wrapper fino sobre o Select do base-ui pra uso em formulario (name +
// required viram um input escondido, ver SelectRoot.Props em
// node_modules/@base-ui/react/select/root/SelectRoot.d.ts) -- repetido em
// intencao-form e disponibilidade-form, por isso virou componente proprio.
export function SelectField({
  name,
  label,
  placeholder,
  items,
  required = true,
}: {
  name: string;
  label: string;
  placeholder: string;
  items: Array<{ value: string; label: string }>;
  required?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-sm font-medium">{label}</label>
      <Select name={name} items={items} required={required}>
        <SelectTrigger className="w-full">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
