import { CloudUpload } from "lucide-react";
import { useTab } from "../../../contexts/TabContext";
import { Button } from "../../ui/button";
import EmptyState from "../../ui/EmptyState";

interface NoRowsProps {
  isEmpty: boolean;
  search: string;
  onShowAll: () => void;
}

/** Empty states for the assessments table: an empty semester or a filter with no matches. */
const NoRows = ({ isEmpty, search, onShowAll }: NoRowsProps) => {
  const { setActiveTab } = useTab();

  if (isEmpty) {
    return (
      <EmptyState
        title="No assessments yet"
        description="Upload a course outline and every assessment in it is added for you."
        action={
          <Button type="button" onClick={() => setActiveTab("add")}>
            <CloudUpload aria-hidden />
            Upload an outline
          </Button>
        }
      />
    );
  }

  return (
    <EmptyState
      title="No assessments found"
      description={
        search.trim()
          ? `Nothing here matches "${search.trim()}".`
          : "Nothing matches the current filter."
      }
      action={
        <Button type="button" variant="secondary" onClick={onShowAll}>
          Show all
        </Button>
      }
    />
  );
};

export default NoRows;
