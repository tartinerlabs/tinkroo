import { useSaved } from "@mobile/data/store";
import {
  checkModel,
  formatSize,
  ISSUE_MESSAGES,
  type ModelCheck,
} from "@tinkroo/mesh";
import { File } from "expo-file-system";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import {
  Input,
  Label,
  ListGroup,
  Separator,
  TextField,
  Typography,
  useThemeColor,
  useToast,
} from "heroui-native";
import { useEffect, useState, useTransition } from "react";
import { ScrollView, View } from "react-native";

const MAX_NAME = 80;

/** "cable-clip_v3.stl" -> "Cable clip v3" */
const nameFromFile = (file: string) => {
  const words = file
    .replace(/\.[^.]+$/, "")
    .replace(/[-_]+/g, " ")
    .trim();
  return (words.charAt(0).toUpperCase() + words.slice(1)).slice(0, MAX_NAME);
};

/** "2.4 MB" */
const fileSize = (bytes: number) =>
  bytes >= 1_000_000
    ? `${(bytes / 1_000_000).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1000))} KB`;

/**
 * Names a model picked from Files (the add sheet opens the picker), checks it
 * on this phone and saves it. The file stays on this phone until a maker
 * accepts an order with it.
 */
export default function UploadModelScreen() {
  const {
    file = "",
    bytes = "0",
    uri = "",
  } = useLocalSearchParams<{
    file?: string;
    bytes?: string;
    uri?: string;
  }>();
  const saved = useSaved();
  const { toast } = useToast();
  const [linkColor, muted, warning] = useThemeColor([
    "link",
    "muted",
    "warning",
  ]);
  const [name, setName] = useState(() => nameFromFile(file));
  const [check, setCheck] = useState<ModelCheck>();
  const [isPending, startTransition] = useTransition();
  const canSave = name.trim().length > 0 && !isPending;

  // Read on this phone, not uploaded: size, separate parts and likely problems.
  useEffect(() => {
    if (!uri) return;
    startTransition(async () => {
      try {
        setCheck(checkModel(file, await new File(uri).bytes()));
      } catch {
        setCheck({ ok: false, reason: "unreadable" });
      }
    });
  }, [file, uri]);
  const issues = check?.ok ? check.issues : [];

  const save = () => {
    if (!canSave) return;
    saved.add({
      id: `file-${Date.now()}`,
      name: name.trim().slice(0, MAX_NAME),
      source: file,
      hex: "#e7e5e4",
      isNew: true,
      ...(check?.ok
        ? {
            size: formatSize(check.sizeMm),
            parts: check.parts,
            fit: issues[0]
              ? { ok: false, message: ISSUE_MESSAGES[issues[0]] }
              : undefined,
          }
        : {}),
    });
    router.back();
    toast.show({ label: `Saved ${name.trim()}` });
  };

  return (
    <View className="flex-1 bg-background">
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button
          tintColor={linkColor}
          onPress={() => router.back()}
        >
          Cancel
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          tintColor={linkColor}
          disabled={!canSave}
          onPress={save}
        >
          Save
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        className="bg-background"
        contentContainerClassName="w-full max-w-2xl self-center p-4 gap-6"
      >
        <TextField isRequired>
          <Label>Name</Label>
          <Input
            value={name}
            onChangeText={setName}
            maxLength={MAX_NAME}
            returnKeyType="done"
            onSubmitEditing={save}
          />
        </TextField>

        <View className="gap-1">
          <Typography type="body-xs" color="muted" className="px-4">
            From your file
          </Typography>
          <ListGroup accessibilityLabel="Your file">
            <ListGroup.Item>
              <ListGroup.ItemPrefix>
                <SymbolView
                  name={{ ios: "doc", android: "description" }}
                  size={18}
                  tintColor={muted}
                  accessible={false}
                />
              </ListGroup.ItemPrefix>
              <ListGroup.ItemContent>
                <ListGroup.ItemTitle numberOfLines={1}>
                  {file}
                </ListGroup.ItemTitle>
              </ListGroup.ItemContent>
              <ListGroup.ItemSuffix>
                <Typography color="muted" className="tabular-nums">
                  {fileSize(Number(bytes))}
                </Typography>
              </ListGroup.ItemSuffix>
            </ListGroup.Item>
            <Separator className="mx-4" />
            <ListGroup.Item>
              <ListGroup.ItemPrefix>
                <SymbolView
                  name={{ ios: "ruler", android: "straighten" }}
                  size={18}
                  tintColor={muted}
                  accessible={false}
                />
              </ListGroup.ItemPrefix>
              <ListGroup.ItemContent>
                <ListGroup.ItemTitle>
                  {check?.ok || isPending ? "Size" : "Size and fit"}
                </ListGroup.ItemTitle>
              </ListGroup.ItemContent>
              <ListGroup.ItemSuffix>
                <Typography color="muted" className="tabular-nums">
                  {isPending
                    ? "Checking…"
                    : check?.ok
                      ? formatSize(check.sizeMm)
                      : "The maker checks"}
                </Typography>
              </ListGroup.ItemSuffix>
            </ListGroup.Item>
            {check?.ok && check.parts > 1 ? (
              <>
                <Separator className="mx-4" />
                <ListGroup.Item>
                  <ListGroup.ItemPrefix>
                    <SymbolView
                      name={{ ios: "square.on.square", android: "layers" }}
                      size={18}
                      tintColor={muted}
                      accessible={false}
                    />
                  </ListGroup.ItemPrefix>
                  <ListGroup.ItemContent>
                    <ListGroup.ItemTitle>Parts</ListGroup.ItemTitle>
                  </ListGroup.ItemContent>
                  <ListGroup.ItemSuffix>
                    <Typography color="muted" className="tabular-nums">
                      {check.parts}
                    </Typography>
                  </ListGroup.ItemSuffix>
                </ListGroup.Item>
              </>
            ) : null}
          </ListGroup>
        </View>

        {issues.map((issue) => (
          <View key={issue} className="flex-row gap-2 px-1">
            <SymbolView
              name={{ ios: "exclamationmark.triangle", android: "warning" }}
              size={15}
              tintColor={warning}
              accessible={false}
            />
            <Typography type="body-sm" className="flex-1 text-warning">
              {ISSUE_MESSAGES[issue]}
            </Typography>
          </View>
        ))}
        {check && !check.ok && check.reason === "unreadable" ? (
          <Typography type="body-sm" color="muted" className="px-1">
            We couldn't read this file. You can still save it, and your maker
            will check it.
          </Typography>
        ) : null}

        <View className="flex-row gap-2 px-1">
          <SymbolView
            name={{ ios: "lock", android: "lock" }}
            size={15}
            tintColor={muted}
            accessible={false}
          />
          <Typography type="body-sm" color="muted" className="flex-1">
            Only the maker who accepts your order can download this file.
          </Typography>
        </View>
      </ScrollView>
    </View>
  );
}
