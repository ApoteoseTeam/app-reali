import { StyleSheet } from 'react-native';
import { colors } from '../../theme/colors';

export const styles = StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.white },
    header: {
        minHeight: 64,
        justifyContent: 'center',
        paddingHorizontal: 16,
        backgroundColor: colors.azulGestao,
    },
    title: {
        color: colors.white,
        fontSize: 18,
        fontWeight: '700',
        textAlign: 'center',
    },
    scroll: { flex: 1 },
    content: {
        width: '100%',
        maxWidth: 640,
        alignSelf: 'center',
        padding: 16,
        paddingBottom: 24,
        gap: 10,
    },
    success: { color: colors.secondaryDark, fontWeight: '600' },
    saved: { color: colors.secondaryDark, fontSize: 13 },
    conflict: { gap: 8 },
});
