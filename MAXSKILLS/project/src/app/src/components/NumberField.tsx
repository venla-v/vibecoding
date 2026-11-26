import { parseNumberInput } from '@workout/core';
import { TextField, type TextFieldProps } from './TextField';

export interface NumberFieldProps extends Omit<TextFieldProps, 'value' | 'onChangeText' | 'onChange' | 'keyboardType'> {
  accessibilityLabel: string;
  /** Raw text the user typed; keep it in the caller so partial input like "82," is not lost. */
  text: string;
  onChangeValue: (text: string, value: number | null) => void;
}

export function NumberField({ text, onChangeValue, ...rest }: NumberFieldProps) {
  return <TextField keyboardType="decimal-pad" inputMode="decimal" value={text} onChangeText={(s) => onChangeValue(s, parseNumberInput(s))} {...rest} />;
}
