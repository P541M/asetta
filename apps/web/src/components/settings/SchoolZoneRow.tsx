import { browserTimeZone, timeZoneOptions } from "../../utils/timeZone";
import { NativeSelect } from "../ui/native-select";
import SettingsRow from "./SettingsRow";

interface SchoolZoneRowProps {
  /** The chosen zone, or "" to read due times on the device's clock. */
  value: string;
  onChange: (zone: string) => void;
}

const SchoolZoneRow = ({ value, onChange }: SchoolZoneRowProps) => {
  const device = browserTimeZone();
  const options = timeZoneOptions([device, value || null]);
  // The device's zone comes first, and stays out of its region so no value appears twice
  const deviceOption = options.find(({ zone }) => zone === device);
  const rest = options.filter((option) => option !== deviceOption);
  const regions = [...new Set(rest.map(({ region }) => region))];

  return (
    <SettingsRow
      label="School time zone"
      htmlFor="schoolTimeZone"
      description="Due times are read in this zone, wherever you are"
      descriptionId="schoolTimeZone-hint"
      wide
    >
      <NativeSelect
        id="schoolTimeZone"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby="schoolTimeZone-hint"
      >
        <option value="">Same as this device</option>
        {deviceOption && (
          <option value={deviceOption.zone}>{deviceOption.label} (this device)</option>
        )}
        {regions.map((region) => (
          <optgroup key={region} label={region}>
            {rest
              .filter((option) => option.region === region)
              .map(({ zone, label }) => (
                <option key={zone} value={zone}>
                  {label}
                </option>
              ))}
          </optgroup>
        ))}
      </NativeSelect>
    </SettingsRow>
  );
};

export default SchoolZoneRow;
