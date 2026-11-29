import type { MutationStatus } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { ApiError } from "../api";
import { Button } from "../components/button";
import { ErrorPanel } from "../components/error-panel";
import {
  getOptionDisabledMessage,
  LabeledTextInput,
  type OptionDisabledMessageType,
  TypeSelector,
} from "../components/form-elements";
import {
  ModalFooter,
  ModalLayout,
  SaveButton,
} from "../components/modal-layout";
import { UpgradePill } from "../components/pill";
import {
  type SavedSegment,
  SEGMENT_TYPE_LABELS,
  SegmentType,
} from "../filtering/segments";
import { Role, type UserContextValue } from "../user-context";

const nameInputProps = { id: "name", label: "Segment name" };

interface ApiRequestProps {
  status: MutationStatus;
  error?: unknown;
  reset: () => void;
}

interface SegmentModalProps {
  user: UserContextValue;
  siteSegmentsAvailable: boolean;
  onClose: () => void;
}

export const CreateSegmentModal = ({
  segment,
  onClose,
  onSave,
  siteSegmentsAvailable,
  user,
  suggestedName,
  error,
  reset,
  status,
}: SegmentModalProps &
  ApiRequestProps & {
    segment?: SavedSegment;
    suggestedName: string;
    onSave: (input: Pick<SavedSegment, "name" | "type">) => void;
  }) => {
  const defaultName = segment?.name
    ? `Copy of ${segment.name}`.slice(0, 255)
    : suggestedName;
  const [name, setName] = useState(defaultName);
  const defaultType =
    segment?.type === SegmentType.site &&
    siteSegmentsAvailable &&
    hasSiteSegmentPermission(user)
      ? SegmentType.site
      : SegmentType.personal;

  const [type, setType] = useState<SegmentType>(defaultType);

  const siteOptionDisabledMessage = getSiteSegmentDisabledMessage({
    siteSegmentsAvailable,
    user,
  });

  const disabledMessage =
    type === SegmentType.site ? siteOptionDisabledMessage : null;

  return (
    <ModalLayout title="Create segment" onClose={onClose}>
      <LabeledTextInput
        {...nameInputProps}
        focusOnMount
        value={name}
        onChange={setName}
        placeholder={suggestedName}
      />
      <SegmentTypeSelector
        type={type}
        setType={setType}
        siteOptionDisabledMessage={siteOptionDisabledMessage}
      />
      <ModalFooter>
        <Button theme="secondary" size="sm" onClick={onClose}>
          Cancel
        </Button>
        <SaveButton
          disabled={status === "pending" || disabledMessage !== null}
          onSave={() => {
            const trimmedName = name.trim();
            const saveableName = trimmedName.length
              ? trimmedName
              : suggestedName;
            onSave({ name: saveableName, type });
          }}
        />
      </ModalFooter>
      {error !== null && (
        <ErrorPanel
          className="mt-4"
          errorMessage={
            error instanceof ApiError
              ? error.message
              : "Something went wrong creating segment"
          }
          onClose={reset}
        />
      )}
    </ModalLayout>
  );
};

function getDeleteNotice(segment: SavedSegment) {
  if (segment.type === SegmentType.site) {
    return "This site segment will be removed for everyone with access to this dashboard. Are you sure?";
  }
  return "Are you sure?";
}

export const DeleteSegmentModal = ({
  onClose,
  onSave,
  segment,
  status,
  error,
  reset,
}: {
  onClose: () => void;
  onSave: (input: Pick<SavedSegment, "id">) => void;
  segment: SavedSegment;
} & ApiRequestProps) => {
  const deleteDisabled = status === "pending";

  return (
    <ModalLayout
      title={`Delete ${SEGMENT_TYPE_LABELS[segment.type].toLowerCase()}`}
      onClose={onClose}
    >
      <p className="text-sm dark:text-gray-100">
        {`You’re about to delete `}
        <span className="break-all font-semibold">{`“${segment.name}”`}</span>
        {". "}
        {getDeleteNotice(segment)}
      </p>
      <ModalFooter>
        <Button theme="secondary" size="sm" onClick={onClose}>
          Cancel
        </Button>
        <Button
          theme="danger"
          size="sm"
          disabled={deleteDisabled}
          onClick={deleteDisabled ? () => {} : () => onSave({ id: segment.id })}
        >
          Delete
        </Button>
      </ModalFooter>
      {error !== null && (
        <ErrorPanel
          className="mt-4"
          errorMessage={
            error instanceof ApiError
              ? error.message
              : "Something went wrong deleting segment"
          }
          onClose={reset}
        />
      )}
    </ModalLayout>
  );
};

const getSiteSegmentDisabledMessage = ({
  siteSegmentsAvailable,
  user,
}: {
  siteSegmentsAvailable: boolean;
  user: UserContextValue;
}) =>
  getOptionDisabledMessage({
    optionAvailable: siteSegmentsAvailable,
    userHasOptionPermissions: hasSiteSegmentPermission(user),
    userCanUpgradeSubscription: user.role === Role.owner,
  });

const SegmentTypeSelector = ({
  type,
  setType,
  siteOptionDisabledMessage,
}: {
  type: SegmentType;
  setType: (type: SegmentType) => void;
  siteOptionDisabledMessage: OptionDisabledMessageType | null;
}) => (
  <TypeSelector<SegmentType>
    idPrefix="segment-type"
    options={[
      {
        type: SegmentType.personal,
        name: SEGMENT_TYPE_LABELS[SegmentType.personal],
        description: "Visible only to you",
      },
      {
        type: SegmentType.site,
        name: SEGMENT_TYPE_LABELS[SegmentType.site],
        description: "Visible to others on the site",
        disabled: siteOptionDisabledMessage !== null,
        pill:
          siteOptionDisabledMessage === "upgrade-subscription-yourself" ||
          siteOptionDisabledMessage === "upgrade-subscription-reach-out" ? (
            <UpgradePill plan="Upgrade needed" />
          ) : null,
        tooltipContent:
          siteOptionDisabledMessage !== null ? (
            <SegmentTypeDisabledMessage
              messageType={siteOptionDisabledMessage}
            />
          ) : null,
      },
    ]}
    value={type}
    onChange={setType}
  />
);

const SegmentTypeDisabledMessage = ({
  messageType,
}: {
  messageType: OptionDisabledMessageType;
}): Exclude<ReactNode, undefined> => {
  switch (messageType) {
    case "no-permissions": {
      return "You don't have enough permissions to change segment to this type";
    }
    case "upgrade-subscription-yourself": {
      return "Upgrade your plan to share segments with others.";
    }
    case "upgrade-subscription-reach-out": {
      return "Ask a team owner to upgrade your plan to share segments with others.";
    }
  }
};

export const UpdateSegmentModal = ({
  onClose,
  onSave,
  segment,
  siteSegmentsAvailable,
  user,
  namePlaceholder,
  status,
  error,
  reset,
}: SegmentModalProps &
  ApiRequestProps & {
    namePlaceholder: string;
    onSave: (input: Pick<SavedSegment, "id" | "name" | "type">) => void;
    segment: SavedSegment;
  }) => {
  const [name, setName] = useState(segment.name);
  const [type, setType] = useState<SegmentType>(segment.type);

  const siteOptionDisabledMessage = getSiteSegmentDisabledMessage({
    siteSegmentsAvailable,
    user,
  });

  const disabledMessage =
    type === SegmentType.site ? siteOptionDisabledMessage : null;

  return (
    <ModalLayout title="Update segment" onClose={onClose}>
      <LabeledTextInput
        {...nameInputProps}
        focusOnMount
        value={name}
        onChange={setName}
        placeholder={namePlaceholder}
      />
      <SegmentTypeSelector
        type={type}
        setType={setType}
        siteOptionDisabledMessage={siteOptionDisabledMessage}
      />
      <ModalFooter>
        <Button theme="secondary" size="sm" onClick={onClose}>
          Cancel
        </Button>
        <SaveButton
          disabled={status === "pending" || disabledMessage !== null}
          onSave={() => {
            const trimmedName = name.trim();
            const saveableName = trimmedName.length
              ? trimmedName
              : namePlaceholder;
            onSave({ id: segment.id, name: saveableName, type });
          }}
        />
      </ModalFooter>
      {error !== null && (
        <ErrorPanel
          className="mt-4"
          errorMessage={
            error instanceof ApiError
              ? error.message
              : "Something went wrong updating segment"
          }
          onClose={reset}
        />
      )}
    </ModalLayout>
  );
};

const hasSiteSegmentPermission = (user: UserContextValue) => {
  return [Role.admin, Role.owner, Role.editor, "super_admin"].includes(
    user.role,
  );
};
