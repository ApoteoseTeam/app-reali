import { StyleSheet } from 'react-native';
import { colors } from '../../theme/colors';

export const styles = StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.white },
    header: {
        minHeight: 56,
        paddingHorizontal: 12,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: colors.azulGestao,
    },
    title: { color: colors.white, fontSize: 17, fontWeight: '700' },
    back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    headerSpacer: { width: 44 },
    scroll: { flex: 1 },
    content: {
        width: '100%',
        maxWidth: 600,
        alignSelf: 'center',
        padding: 20,
        gap: 16,
    },
    field: { gap: 6 },
    label: { color: colors.azulGestao, fontSize: 14, fontWeight: '700' },
    ingredient: { padding: 12, gap: 8, borderRadius: 12, backgroundColor: '#E6F2DA' },
    ingredientHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    input: { backgroundColor: colors.white },
    measurement: { flexDirection: 'row', gap: 8 },
    measurementInput: { flex: 1, minWidth: 0 },
    remove: {
        width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white,
        alignItems: 'center', justifyContent: 'center',
    },
    filled: { backgroundColor: colors.azulGestao },
    outlined: { borderWidth: 1, borderColor: colors.azulGestao, backgroundColor: colors.white },
    blueText: { color: colors.azulGestao },
    disabled: { opacity: 0.5 },
    error: { color: '#B92D23' },
});
