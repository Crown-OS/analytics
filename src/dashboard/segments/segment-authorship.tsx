import type { SavedSegment, SavedSegmentPublic } from "../filtering/segments";
import { formatDayShort, parseNaiveDate } from "../util/date";

type SegmentAuthorshipProps = {
  className?: string;
  showOnlyPublicData: boolean;
  segment: SavedSegmentPublic | SavedSegment;
};

export function SegmentAuthorship({
  className,
  showOnlyPublicData,
  segment,
}: SegmentAuthorshipProps) {
  const authorLabel =
    showOnlyPublicData === true
      ? null
      : (segment.owner_name ?? "(Removed User)");

  const { updated_at, inserted_at } = segment;
  const showUpdatedAt = updated_at !== inserted_at;

  return (
    <span className={className}>
      <span>
        {`Created on ${formatDayShort(parseNaiveDate(inserted_at))}`}
        {!showUpdatedAt && !!authorLabel && ` by ${authorLabel}`}
      </span>
      {showUpdatedAt && (
        <>
          {" • "}
          <span>
            {`last updated on ${formatDayShort(parseNaiveDate(updated_at))}`}
            {!!authorLabel && ` by ${authorLabel}`}
          </span>
        </>
      )}
    </span>
  );
}
