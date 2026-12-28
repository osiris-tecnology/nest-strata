import { Box, Text } from "ink";
import { useMemo, useState } from "react";

import { useTheme } from "@/components/ui/theme-provider";
import { useInput } from "@/hooks/use-input";

export interface TreeMultiSelectNode<T = string> {
  value: T;
  label: string;
  hint?: string;
  children?: TreeMultiSelectNode<T>[];
  disabled?: boolean;
}

export interface TreeMultiSelectProps<T = string> {
  nodes: TreeMultiSelectNode<T>[];
  /** Controlled set of selected *leaf* values. */
  value?: T[];
  onChange?: (values: T[]) => void;
  onSubmit?: (values: T[]) => void;
  expandedByDefault?: boolean;
  /** Number of rows to show at once (scrolling window). */
  height?: number;
}

interface FlatNode<T> {
  node: TreeMultiSelectNode<T>;
  depth: number;
  path: string;
  hasChildren: boolean;
  leaves: T[];
}

const collectLeaves = <T,>(node: TreeMultiSelectNode<T>): T[] => {
  if (!node.children || node.children.length === 0) return [node.value];

  return node.children.flatMap(collectLeaves);
};

const allParentPaths = <T,>(
  nodes: TreeMultiSelectNode<T>[],
  prefix: string,
): string[] => {
  const paths: string[] = [];
  nodes.forEach((node, i) => {
    const path = `${prefix}/${i}`;
    if (node.children && node.children.length > 0) {
      paths.push(path, ...allParentPaths(node.children, path));
    }
  });

  return paths;
};

const flatten = <T,>(
  nodes: TreeMultiSelectNode<T>[],
  depth: number,
  expanded: Set<string>,
  prefix: string,
): FlatNode<T>[] => {
  const result: FlatNode<T>[] = [];
  nodes.forEach((node, i) => {
    const path = `${prefix}/${i}`;
    const hasChildren = Boolean(node.children && node.children.length > 0);
    result.push({ node, depth, path, hasChildren, leaves: collectLeaves(node) });
    if (hasChildren && expanded.has(path)) {
      result.push(...flatten(node.children ?? [], depth + 1, expanded, path));
    }
  });

  return result;
};

/**
 * A checkable tree. Parent nodes group leaves; toggling a parent selects or
 * clears all of its descendants, and a parent renders as fully (◉), partially
 * (◐) or not (○) selected. Only leaf values are reported through `value`.
 *
 * Keys: ↑/↓ move · → expand · ← collapse · Space toggle · Enter confirm.
 */
export const TreeMultiSelect = <T = string,>({
  nodes,
  value: controlledValue,
  onChange,
  onSubmit,
  expandedByDefault = false,
  height,
}: TreeMultiSelectProps<T>) => {
  const theme = useTheme();
  const [cursor, setCursor] = useState(0);
  const [internalSelected, setInternalSelected] = useState<T[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(() =>
    expandedByDefault ? new Set(allParentPaths(nodes, "")) : new Set(),
  );

  const selected = controlledValue ?? internalSelected;
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const flat = flatten(nodes, 0, expanded, "");

  const setSelected = (next: T[]) => {
    if (controlledValue === undefined) setInternalSelected(next);
    onChange?.(next);
  };

  const scrollOffset = (() => {
    if (!height) return 0;
    const half = Math.floor(height / 2);
    const maxOffset = Math.max(0, flat.length - height);

    return Math.min(Math.max(0, cursor - half), maxOffset);
  })();

  const visible = height ? flat.slice(scrollOffset, scrollOffset + height) : flat;

  useInput((input, key) => {
    if (key.upArrow) {
      setCursor(c => Math.max(0, c - 1));
    } else if (key.downArrow) {
      setCursor(c => Math.min(flat.length - 1, c + 1));
    } else if (key.rightArrow) {
      const item = flat[cursor];
      if (item?.hasChildren) {
        setExpanded(prev => new Set(prev).add(item.path));
      }
    } else if (key.leftArrow) {
      const item = flat[cursor];
      if (item?.hasChildren) {
        setExpanded(prev => {
          const next = new Set(prev);
          next.delete(item.path);

          return next;
        });
      }
    } else if (input === " ") {
      const item = flat[cursor];
      if (!item || item.node.disabled) return;
      const allSelected = item.leaves.every(v => selectedSet.has(v));
      const next = new Set(selectedSet);
      if (allSelected) {
        for (const v of item.leaves) next.delete(v);
      } else {
        for (const v of item.leaves) next.add(v);
      }
      setSelected([...next]);
    } else if (key.return) {
      onSubmit?.(selected);
    }
  });

  return (
    <Box flexDirection="column">
      {visible.map((item, visibleIdx) => {
        const idx = scrollOffset + visibleIdx;
        const isCursor = idx === cursor;
        const selectedCount = item.leaves.filter(v => selectedSet.has(v)).length;
        const allSel = selectedCount > 0 && selectedCount === item.leaves.length;
        const someSel = selectedCount > 0 && !allSel;

        const checkbox = allSel ? "◉" : someSel ? "◐" : "○";
        const expandIcon = item.hasChildren
          ? expanded.has(item.path)
            ? "▼"
            : "▶"
          : " ";

        let checkColor: string;
        if (item.node.disabled) checkColor = theme.colors.mutedForeground;
        else if (allSel) checkColor = theme.colors.primary;
        else if (someSel) checkColor = theme.colors.accent;
        else checkColor = theme.colors.foreground;

        return (
          <Box key={`${item.path}-${idx}`} gap={1}>
            <Text color={isCursor ? theme.colors.primary : undefined}>
              {isCursor ? "›" : " "}
            </Text>
            <Text>{"  ".repeat(item.depth)}</Text>
            <Text color={theme.colors.mutedForeground}>{expandIcon}</Text>
            <Text color={checkColor}>{checkbox}</Text>
            <Text
              color={isCursor ? theme.colors.primary : theme.colors.foreground}
              bold={isCursor || item.hasChildren}
              dimColor={item.node.disabled}
            >
              {item.node.label}
            </Text>
            {item.node.hint && (
              <Text color={theme.colors.mutedForeground} dimColor>
                {item.node.hint}
              </Text>
            )}
          </Box>
        );
      })}
    </Box>
  );
};
