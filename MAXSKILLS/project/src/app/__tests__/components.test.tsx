import { fireEvent, render, screen } from '@testing-library/react-native';
import { Button, NumberField } from '../src/components';

describe('components', () => {
  it('NumberField parses decimal input with comma or dot', async () => {
    const onChangeValue = jest.fn();
    await render(<NumberField label="Weight" accessibilityLabel="Weight in kg" text="" onChangeValue={onChangeValue} />);
    const input = screen.getByLabelText('Weight in kg');
    expect(input.props.keyboardType).toBe('decimal-pad');
    await fireEvent.changeText(input, '82,5');
    expect(onChangeValue).toHaveBeenLastCalledWith('82,5', 82.5);
    await fireEvent.changeText(input, 'abc');
    expect(onChangeValue).toHaveBeenLastCalledWith('abc', null);
  });

  it('Button exposes role, label and a 48pt minimum touch target', async () => {
    const onPress = jest.fn();
    await render(<Button title="Save" onPress={onPress} />);
    const btn = screen.getByRole('button', { name: 'Save' });
    expect(btn).toHaveStyle({ minHeight: 48 });
    await fireEvent.press(btn);
    expect(onPress).toHaveBeenCalled();
  });
});
