type GroupPathNode = {
  id: string;
  name: string;
  parentGroupId: string | null;
  sortOrder?: number | null;
};

export function createGroupPathNodesResolver(groups: GroupPathNode[]) {
  const groupById = new Map(groups.map((group) => [group.id, group]));
  const pathSegmentsByGroupId = new Map<string, GroupPathNode[]>();
  const resolvingGroupIds = new Set<string>();

  const resolveSegments = (groupId: string): GroupPathNode[] => {
    const cachedSegments = pathSegmentsByGroupId.get(groupId);
    if (cachedSegments) {
      return [...cachedSegments];
    }

    const group = groupById.get(groupId);
    if (!group || resolvingGroupIds.has(groupId)) {
      return [
        { id: groupId, name: `Unknown group ${groupId}`, parentGroupId: null },
      ];
    }

    resolvingGroupIds.add(groupId);
    const parentSegments = group.parentGroupId
      ? resolveSegments(group.parentGroupId)
      : [];
    resolvingGroupIds.delete(groupId);

    const segments = [...parentSegments, group];
    pathSegmentsByGroupId.set(groupId, segments);
    return [...segments];
  };

  return resolveSegments;
}

export function createGroupPathSegmentsResolver(groups: GroupPathNode[]) {
  const resolveNodes = createGroupPathNodesResolver(groups);
  return (groupId: string) => resolveNodes(groupId).map((group) => group.name);
}

export function createGroupPathResolver(groups: GroupPathNode[]) {
  const resolveSegments = createGroupPathSegmentsResolver(groups);
  return (groupId: string): string => resolveSegments(groupId).join(" / ");
}

export function getGroupPath(groupId: string, groups: GroupPathNode[]): string {
  return createGroupPathResolver(groups)(groupId);
}

export function getGroupPathSegments(
  groupId: string,
  groups: GroupPathNode[],
): string[] {
  return createGroupPathSegmentsResolver(groups)(groupId);
}
