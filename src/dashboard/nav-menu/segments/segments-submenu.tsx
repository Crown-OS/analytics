import { EllipsisHorizontalIcon } from "@heroicons/react/24/solid";
import classNames from "classnames";
import { useMemo } from "react";
import { popover, SelectedCheckmark } from "../../components/popover";
import { SearchInput } from "../../components/search-input";
import { useDashboardStateContext } from "../../dashboard-state-context";
import {
  getAttributionDateLabel,
  getSearchToSetSegmentFilter,
  getSegmentAuthorship,
  isListableSegment,
  type SavedSegment,
  type SavedSegmentPublic,
} from "../../filtering/segments";
import { useSegmentsContext } from "../../filtering/segments-context";
import { useSearchableItems } from "../../hooks/use-searchable-items";
import { AppNavigationLink } from "../../navigation/use-app-navigate";
import { useSiteContext } from "../../site-context";
import { Role, useUserContext } from "../../user-context";

const mutedRowClassName = classNames(
  popover.items.classNames.iconRow,
  "text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200",
);

const INITIAL_SEGMENTS_SHOWN = 6;

export const useListableSegments = (): {
  segments: (SavedSegment | SavedSegmentPublic)[];
  visible: boolean;
} => {
  const site = useSiteContext();
  const user = useUserContext();
  const { segments, limitedToSegment } = useSegmentsContext();
  const { expandedSegment } = useDashboardStateContext();

  const listableSegments = useMemo(
    () =>
      segments.filter((segment) => isListableSegment({ segment, site, user })),
    [segments, site, user],
  );

  return {
    segments: listableSegments,
    visible:
      !expandedSegment &&
      limitedToSegment === null &&
      !!listableSegments.length,
  };
};

export const SegmentsSubmenu = ({
  closeList,
  selectedId,
}: {
  closeList: () => void;
  selectedId?: number | string;
}) => {
  const user = useUserContext();
  const site = useSiteContext();
  const { segments } = useListableSegments();

  const isPublicListQuery = !user.loggedIn || user.role === Role.public;

  const showAuthorship = site.siteSegmentsAvailable;

  const {
    filteredData,
    showableData,
    showSearch,
    countOfMoreToShow,
    handleShowAll,
    handleClearSearch,
    handleSearchInput,
    searchRef,
    searching,
  } = useSearchableItems({
    data: segments,
    maxItemsInitially: INITIAL_SEGMENTS_SHOWN,
    itemMatchesSearchValue: (segment, trimmedSearch) =>
      segment.name.toLowerCase().includes(trimmedSearch.toLowerCase()),
  });

  return (
    <div className="flex flex-col gap-y-1">
      {showSearch && (
        <SearchInput
          searchRef={searchRef}
          className="!max-w-none"
          onSearch={handleSearchInput}
        />
      )}

      <div className="flex flex-col gap-y-0.5 max-h-100 overflow-y-auto">
        {showableData.map((segment) => (
          <SegmentLink
            key={segment.id}
            segment={segment}
            selected={String(segment.id) === String(selectedId)}
            showAuthorship={showAuthorship}
            showOnlyPublicData={isPublicListQuery}
            closeList={closeList}
          />
        ))}
        {countOfMoreToShow > 0 && (
          <button
            type="button"
            className={mutedRowClassName}
            onClick={handleShowAll}
          >
            <span className={popover.items.classNames.label}>
              {`Show ${countOfMoreToShow} more`}
            </span>
            <EllipsisHorizontalIcon
              className={classNames("w-5", popover.items.classNames.rowIcon)}
            />
          </button>
        )}
      </div>
      {searching && !filteredData.length && (
        <button
          type="button"
          className={mutedRowClassName}
          onClick={handleClearSearch}
        >
          No segments found. Clear search to show all.
        </button>
      )}
    </div>
  );
};

const SegmentLink = ({
  segment,
  selected,
  showAuthorship,
  showOnlyPublicData,
  closeList,
}: {
  segment: SavedSegment | SavedSegmentPublic;
  selected: boolean;
  showAuthorship: boolean;
  showOnlyPublicData: boolean;
  closeList: () => void;
}) => {
  const { id, name } = segment;
  const authorship = showAuthorship
    ? getSegmentAuthorship({ segment, showOnlyPublicData })
    : null;
  const dateLabel = getAttributionDateLabel(segment);

  return (
    <AppNavigationLink
      className={classNames(
        popover.items.classNames.iconRow,
        popover.items.classNames.selectedOption,
      )}
      data-selected={selected}
      aria-current={selected || undefined}
      onClick={closeList}
      search={getSearchToSetSegmentFilter({ id, name })}
    >
      <div className="flex flex-col gap-y-0.5 flex-1 min-w-0">
        <div className="truncate" title={name}>
          {name}
        </div>
        <div
          className={classNames(
            "flex items-baseline gap-x-1",
            popover.items.classNames.description,
          )}
        >
          {!!authorship && (
            <span className="truncate min-w-0">{authorship}</span>
          )}
          <span className="whitespace-nowrap shrink-0">
            {authorship ? `• ${dateLabel}` : dateLabel}
          </span>
        </div>
      </div>
      <SelectedCheckmark selected={selected} />
    </AppNavigationLink>
  );
};
