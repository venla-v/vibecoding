import { Component, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { t } from '../i18n';
import { logError } from '../logger';
import { Button } from './Button';

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(err: unknown) {
    logError(err, 'ErrorBoundary');
  }

  render() {
    if (!this.state.failed) return this.props.children;
    // Plain colours: the theme hook cannot be used in a class component.
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16, backgroundColor: '#FFFFFF' }}>
        <Text accessibilityRole="header" style={{ fontSize: 20, color: '#111418' }}>{t('app.errorTitle')}</Text>
        <Button title={t('app.errorRetry')} onPress={() => this.setState({ failed: false })} />
      </View>
    );
  }
}
