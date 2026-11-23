import React, { useEffect, useState } from 'react';
import { LabeledTextField, type LabeledTextFieldProps } from './LabeledTextField';

export interface CommitTextFieldProps extends Omit<LabeledTextFieldProps, 'value' | 'onChangeText' | 'onBlur' | 'onEndEditing'> {
  value: string;
  /** Called on blur / end of editing when the draft differs from `value` (NFR-13). */
  onCommit: (text: string) => void;
}

/** Text field that keeps a local draft while typing and persists it when editing ends. */
export function CommitTextField({ value, onCommit, ...rest }: CommitTextFieldProps) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    if (draft !== value) onCommit(draft);
  };
  return <LabeledTextField {...rest} value={draft} onChangeText={setDraft} onBlur={commit} onEndEditing={commit} />;
}
