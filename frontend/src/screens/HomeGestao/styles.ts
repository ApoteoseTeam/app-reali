import { StyleSheet } from 'react-native';
import { colors } from '../../theme/colors';

export const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.white,
  },

  header: {
    minHeight: 80,
    paddingHorizontal: 18,
    paddingTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.primary,
  },

  logo: {
    width: 40,
    height: 40,
  },

  profile: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#34516F',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },

  scroll: { flex: 1 },

  profilePhoto: {
    width: '100%',
    height: '100%',
  },

  content: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    paddingHorizontal: 18,
    paddingTop: 48,
    paddingBottom: 12,
    gap: 14,
  },

  greeting: {
    gap: 3
  },

  title: {
    color: colors.primary,
    fontSize: 24,
    fontWeight: '700'
  },

  secundaryText: {
    color: '#4D6257',
    fontSize: 13
  },

  indicator: {
    gap: 4,
  },

  date: {
    color: colors.secondary,
    fontSize: 13,
    fontWeight: '700'
  },

  servedIndicator: {
    minHeight: 124,
  },

  snack: {
    padding: 12,
    gap: 3,
    borderWidth: 1,
    borderColor: '#DCE9D5',
    borderRadius: 12,
    backgroundColor: '#F6FAF2',
  },

  titleSnack: {
    color: colors.primary,
    fontSize: 15,
    fontWeight: '700'
  },

  textSnack: {
    color: '#4D6257',
    fontSize: 13
  },

  alert: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FFF4D6',
  },

  textAlert: {
    color: '#624900',
    fontSize: 13,
    lineHeight: 19
  },

  bold: {
    fontWeight: '700'
  },

  assistant: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 10,
  },

  balloon: {
    flexShrink: 1,
    maxWidth: 210,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#E3F2D1',
    color: colors.primary,
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '700',
  },

  assistantButton: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
