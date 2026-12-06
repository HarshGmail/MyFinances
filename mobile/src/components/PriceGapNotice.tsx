import { Pressable, Text, View } from 'react-native';
import { describePriceGaps, PriceAvailability } from '@myfinances/core/hooks/dataFeeds';

export function PriceGapNotice({ availability }: { availability: PriceAvailability }) {
  if (!availability.hasGaps) return null;
  return (
    <View
      accessibilityRole="alert"
      className="flex-row items-center justify-between gap-3 rounded-xl border border-border bg-accent px-4 py-3"
    >
      <Text className="flex-1 text-xs text-muted">{describePriceGaps(availability)}</Text>
      <Pressable
        onPress={availability.retry}
        accessibilityRole="button"
        className="rounded-lg border border-border px-3 py-1.5"
      >
        <Text className="text-xs font-semibold text-foreground">Retry</Text>
      </Pressable>
    </View>
  );
}
