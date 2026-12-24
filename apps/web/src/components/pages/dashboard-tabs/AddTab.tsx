import { memo } from "react";
import { Plus } from "lucide-react";
import { TabComponentProps } from "../../../types/dashboard";
import AddAssessmentForm from "../../forms/AddAssessmentForm";
import UploadForm from "../../forms/UploadForm";
import { Button } from "../../ui/button";
import EmptyState from "../../ui/EmptyState";
import PanelHeader from "../../ui/PanelHeader";

const AddTab = memo(function AddTab({ data, urlSemesterId }: TabComponentProps) {
  const { selectedSemesterId, availableCourses, courseColors, openSemesters } = data;

  return (
    <div className="panel-body">
      <PanelHeader title="Add assessments" titleVisible />

      {selectedSemesterId ? (
        /* The two ways in sit side by side once each has room for a form */
        <div className="@container">
          <div className="grid grid-cols-1 gap-10 @min-[68rem]:grid-cols-2">
            <section aria-labelledby="upload-heading">
              <h3 id="upload-heading" className="text-heading text-foreground">
                From a course outline
              </h3>
              <p className="mt-1 mb-4 text-muted-foreground">
                Upload the PDF and every assessment in it is added for you to check.
              </p>
              <UploadForm semesterId={selectedSemesterId} courseColors={courseColors} />
            </section>

            <section
              aria-labelledby="manual-heading"
              className="border-t border-border pt-8 @min-[68rem]:border-t-0 @min-[68rem]:border-l @min-[68rem]:pt-0 @min-[68rem]:pl-10"
            >
              <h3 id="manual-heading" className="mb-4 text-heading text-foreground">
                One at a time
              </h3>
              <AddAssessmentForm
                semesterId={selectedSemesterId}
                courses={availableCourses}
                courseColors={courseColors}
              />
            </section>
          </div>
        </div>
      ) : urlSemesterId ? (
        <EmptyState
          title="Semester not found"
          description="Check the URL or head back to your dashboard."
        />
      ) : (
        <EmptyState
          title="No semesters yet"
          description="Add a semester first, then upload your course outlines to it."
          action={
            <Button type="button" onClick={openSemesters}>
              <Plus aria-hidden />
              Add a semester
            </Button>
          }
        />
      )}
    </div>
  );
});

export default AddTab;
