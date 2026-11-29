import { Modal, StyleSheet, type ModalProps } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '../../theme/colors';

export function SafeModal({ children, transparent, ...props }: ModalProps) {
  return <Modal {...props} transparent={transparent}>
    <SafeAreaProvider>
      <SafeAreaView style={[styles.screen, !transparent && styles.surface]}>
        {children}
      </SafeAreaView>
    </SafeAreaProvider>
  </Modal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  surface: { backgroundColor: colors.white },
});
