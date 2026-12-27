import { useId } from "react";
import { zoneCity } from "../../utils/timeZone";
import { Button } from "../ui/button";

interface SchoolZoneQuestionProps {
  /** The zone the device was in before. */
  before: string;
  device: string;
  onAnswer: (zone: string) => void;
}

/** Asks which zone is the school's, once the device has moved. Neither answer is the default. */
const SchoolZoneQuestion = ({ before, device, onAnswer }: SchoolZoneQuestionProps) => {
  const titleId = useId();

  return (
    <section aria-labelledby={titleId} className="rounded-card card-p-4 bg-secondary/50">
      <h3 id={titleId} className="text-item text-foreground">
        Which time are your due times in?
      </h3>
      <p className="text-muted-foreground">
        This device moved from {zoneCity(before)} time to {zoneCity(device)} time. Pick your
        school&apos;s, and due times stay right wherever you are. You can change it in Settings.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {[before, device].map((zone) => (
          <Button key={zone} type="button" variant="secondary" onClick={() => onAnswer(zone)}>
            {zoneCity(zone)} time
          </Button>
        ))}
      </div>
    </section>
  );
};

export default SchoolZoneQuestion;
