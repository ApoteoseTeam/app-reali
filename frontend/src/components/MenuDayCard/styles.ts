import { StyleSheet } from 'react-native';
import { colors } from '../../theme/colors';

export const styles = StyleSheet.create({
    container: {
        backgroundColor: colors.background,
        borderWidth: 1,
        borderColor: colors.surface,
        borderRadius: 10,
        padding: 12,
        gap: 8,
    },
    day: { fontSize: 14, fontWeight: '700', color: colors.primary },
    meal: { borderTopWidth: 1, borderColor: colors.border, paddingTop: 8, gap: 6 },
    situation: { color: colors.azulGestao, fontSize: 13 },
    edit: { alignSelf: 'flex-start' },
});
