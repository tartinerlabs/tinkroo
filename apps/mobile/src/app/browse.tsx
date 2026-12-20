import { ModelTile } from "@mobile/components/model-tile";
import {
  formatMinutes,
  type IdeaCategory,
  ideas,
  models,
} from "@mobile/data/mock";
import { useSaved } from "@mobile/data/store";
import { router, Stack } from "expo-router";
import {
  PressableFeedback,
  TagGroup,
  Typography,
  useToast,
} from "heroui-native";
import { useState } from "react";
import { ScrollView, useWindowDimensions, View } from "react-native";

const categories: ("All" | IdeaCategory)[] = [
  "All",
  ...new Set(ideas.map((idea) => idea.category)),
];

/**
 * Browse ideas: sample models makers recommend printing. Tapping one adds it
 * to Saved, where it can go in the cart like any other model.
 */
export default function BrowseScreen() {
  const saved = useSaved();
  const { toast } = useToast();
  const [category, setCategory] = useState<(typeof categories)[number]>("All");
  const [query, setQuery] = useState("");
  const { width } = useWindowDimensions();
  const columns = width >= 1024 ? 4 : width >= 700 ? 3 : 2;

  const shown = ideas
    .filter((idea) => category === "All" || idea.category === category)
    .flatMap((idea) => {
      const model = models.find((m) => m.id === idea.modelId);
      return model?.name.toLowerCase().includes(query.trim().toLowerCase())
        ? [{ ...idea, model }]
        : [];
    });
  const rows: (typeof shown)[] = [];
  for (let i = 0; i < shown.length; i += columns) {
    rows.push(shown.slice(i, i + columns));
  }

  const save = (model: (typeof models)[number]) => {
    if (saved.has(model.id)) {
      toast.show({ label: `${model.name} is already in Saved` });
      return;
    }
    saved.add({ ...model, isNew: true });
    toast.show({ label: `Saved ${model.name}` });
  };

  return (
    <>
      <Stack.Screen options={{ headerLargeTitle: true }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button onPress={() => router.back()}>
          Done
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
      <Stack.SearchBar
        placeholder="Search ideas"
        onChangeText={(event) => setQuery(event.nativeEvent.text)}
      />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        className="bg-background"
        contentContainerClassName="w-full max-w-5xl self-center gap-4 pb-8"
      >
        <TagGroup
          className="px-4 pt-2"
          selectionMode="single"
          selectedKeys={[category]}
          onSelectionChange={(keys) => {
            // Tapping the selected category again keeps it selected.
            const [next] = keys;
            if (next) setCategory(next as (typeof categories)[number]);
          }}
          accessibilityLabel="Categories"
        >
          <TagGroup.List>
            {categories.map((c) => (
              <TagGroup.Item key={c} id={c}>
                {c}
              </TagGroup.Item>
            ))}
          </TagGroup.List>
        </TagGroup>

        <View className="gap-6 px-4">
          {shown.length === 0 ? (
            <Typography.Paragraph color="muted" className="py-8 text-center">
              No ideas match “{query.trim()}”.
            </Typography.Paragraph>
          ) : null}
          {rows.map((row) => (
            <View key={row[0].modelId} className="flex-row gap-2">
              {row.map(({ model, category: c }) => {
                const isSaved = saved.has(model.id);
                return (
                  <PressableFeedback
                    key={model.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${model.name}, ${c}, about ${formatMinutes(model.minutes ?? 0)}`}
                    accessibilityHint={
                      isSaved ? "Already in Saved" : "Adds it to Saved"
                    }
                    onPress={() => save(model)}
                    className="flex-1 gap-2"
                  >
                    <ModelTile
                      image={model.image}
                      hex={model.hex}
                      size="fill"
                    />
                    <View className="gap-1 px-1">
                      <Typography
                        type="body-sm"
                        weight="semibold"
                        numberOfLines={2}
                      >
                        {model.name}
                      </Typography>
                      <Typography type="body-xs" color="muted">
                        {isSaved
                          ? "In Saved"
                          : `${c}, ${formatMinutes(model.minutes ?? 0)}`}
                      </Typography>
                    </View>
                  </PressableFeedback>
                );
              })}
              {Array.from({ length: columns - row.length }, (_, i) => (
                <View key={i} className="flex-1" />
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    </>
  );
}
