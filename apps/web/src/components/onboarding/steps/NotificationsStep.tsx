import { useRef, useState } from "react";
import { ChevronDown, Info } from "lucide-react";
import { useOnboarding } from "../../../contexts/OnboardingContext";
import { useAuth } from "../../../contexts/AuthContext";
import { notificationEmailStatus } from "../../../utils/notificationEmail";
import { isPresetTiming, parseCustomDays } from "../../../utils/reminderTiming";
import { isValidEmail } from "../../../utils/validation";
import { StepNavigation } from "../ui/StepNavigation";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Label } from "../../ui/label";
import NumberField from "../../ui/NumberField";
import { Switch } from "../../ui/switch";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "../../ui/dropdown-menu";

const timingOptions = [
  { value: "1", label: "1 day before due date" },
  { value: "2", label: "2 days before due date" },
  { value: "3", label: "3 days before due date (recommended)" },
  { value: "7", label: "1 week before due date" },
];

export function NotificationsStep() {
  const { state, updateUserData, completeOnboarding } = useOnboarding();
  const { user, verifiedEmail } = useAuth();
  const [formData, setFormData] = useState({
    emailNotifications: state.userData.emailNotifications || false,
    notificationDaysBefore: state.userData.notificationDaysBefore || 1,
    email: state.userData.email || "",
  });
  // Custom mode is the student's choice, never read back from the number: a custom 3 is still custom
  const [isCustomDays, setIsCustomDays] = useState(
    () => !isPresetTiming(formData.notificationDaysBefore),
  );
  const [customDays, setCustomDays] = useState(formData.notificationDaysBefore);
  const daysOnEnterRef = useRef(customDays);

  const handleInputChange = (field: string, value: string | boolean | number) => {
    const newFormData = { ...formData, [field]: value };

    // Consent mirrors the notifications switch (one decision, stored in both fields)
    const userData = {
      ...newFormData,
      hasConsentedToNotifications: newFormData.emailNotifications,
    };

    setFormData(newFormData);
    updateUserData(userData);
  };

  const handleDaysChange = (value: string) => {
    if (value === "custom") {
      setIsCustomDays(true);
      const newFormData = { ...formData, notificationDaysBefore: customDays };
      setFormData(newFormData);
      updateUserData(newFormData);
    } else {
      setIsCustomDays(false);
      const dayValue = Number(value);
      const newFormData = { ...formData, notificationDaysBefore: dayValue };
      setFormData(newFormData);
      updateUserData(newFormData);
    }
  };

  const handleCustomDaysChange = (raw: string) => {
    const next = parseCustomDays(raw) ?? daysOnEnterRef.current;
    if (next === customDays) return;
    setCustomDays(next);
    const newFormData = { ...formData, notificationDaysBefore: next };
    setFormData(newFormData);
    updateUserData(newFormData);
  };

  // Another address gets reminders once confirmed through its link, sent when onboarding ends
  const accountEmail = user?.email ?? null;
  const unconfirmed =
    notificationEmailStatus({ email: formData.email, verifiedEmail, accountEmail }) ===
    "unconfirmed";

  const canContinue =
    !formData.emailNotifications || (formData.emailNotifications && isValidEmail(formData.email));

  const customTimingLabel = `Custom (${customDays} day${customDays === 1 ? "" : "s"})`;

  const selectedTiming = isCustomDays
    ? customTimingLabel
    : (timingOptions.find((option) => option.value === formData.notificationDaysBefore.toString())
        ?.label ?? "Select timing");

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-8 text-center">
        <h2 className="mb-2 text-title text-foreground">Reminders by email</h2>
        <p className="text-muted-foreground">One email before each assessment is due.</p>
      </div>

      <div className="mb-6 flex items-center justify-between gap-4 surface-30 surface-p-5 bg-secondary/50">
        <div className="flex-1">
          <h3 className="text-item text-foreground">Remind me by email</h3>
          <p className="mt-1 text-body text-muted-foreground">
            You can change this any time in Settings.
          </p>
        </div>
        <Switch
          checked={formData.emailNotifications}
          onCheckedChange={(checked) => handleInputChange("emailNotifications", checked)}
          aria-label="Remind me by email"
        />
      </div>

      {formData.emailNotifications && (
        <div className="space-y-6">
          <div className="space-y-1.5">
            <Label htmlFor="email">Send reminders to</Label>
            <Input
              type="email"
              id="email"
              autoComplete="email"
              value={formData.email}
              onChange={(e) => handleInputChange("email", e.target.value)}
              placeholder="you@example.com"
              required
            />

            {formData.email && !isValidEmail(formData.email) && (
              <p className="text-body text-destructive">Enter a full email address</p>
            )}

            {unconfirmed && (
              <p className="flex items-start gap-2 text-meta text-muted-foreground">
                <Info className="mt-px size-3.5 shrink-0" aria-hidden />
                We&apos;ll email a link to confirm it. Until it&apos;s confirmed,{" "}
                {accountEmail ? `reminders go to ${accountEmail}` : "no reminders go out"}.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label id="notification-days-label">How long before it is due</Label>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full justify-between"
                  aria-labelledby="notification-days-label notification-days-value"
                  aria-describedby="notification-time-hint"
                >
                  <span id="notification-days-value" className="truncate">
                    {selectedTiming}
                  </span>
                  <ChevronDown className="text-muted-foreground" aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="min-w-64">
                <DropdownMenuRadioGroup
                  value={isCustomDays ? "custom" : String(formData.notificationDaysBefore)}
                  onValueChange={handleDaysChange}
                >
                  {timingOptions.map((option) => (
                    <DropdownMenuRadioItem key={option.value} value={option.value}>
                      {option.label}
                    </DropdownMenuRadioItem>
                  ))}
                  <DropdownMenuRadioItem value="custom">
                    {isCustomDays ? customTimingLabel : "Custom timing"}
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            <p id="notification-time-hint" className="text-body text-muted-foreground">
              Reminders go out at about 9:30 AM in your time zone.
            </p>

            {isCustomDays && (
              <div className="mt-4 space-y-1.5 rounded-card card-p-4 bg-secondary/50">
                <Label htmlFor="custom-days">Custom number of days</Label>
                {/* onCommit makes Enter blur the field so clamped or empty text snaps back */}
                <NumberField
                  id="custom-days"
                  value={customDays}
                  onEnter={() => {
                    daysOnEnterRef.current = customDays;
                  }}
                  onRawChange={handleCustomDaysChange}
                  onCommit={() => {}}
                  placeholder="Enter number of days (1-30)"
                />
                <p className="pt-1 text-body text-muted-foreground">
                  Choose between 1 and 30 days.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      <StepNavigation
        canGoNext={canContinue}
        nextLabel="Finish"
        onNext={completeOnboarding}
        isLoading={state.isLoading}
      />
    </div>
  );
}
