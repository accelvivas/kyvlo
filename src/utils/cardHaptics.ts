import { AndroidHaptics, NotificationFeedbackType, notificationAsync, performAndroidHapticsAsync } from 'expo-haptics';
import { Platform } from 'react-native';

export function confirmCardSave() {
  if (Platform.OS === 'android') void performAndroidHapticsAsync(AndroidHaptics.Confirm).catch(() => {});
  if (Platform.OS === 'ios') void notificationAsync(NotificationFeedbackType.Success).catch(() => {});
}
