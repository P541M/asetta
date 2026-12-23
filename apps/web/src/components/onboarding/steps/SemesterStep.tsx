import React, { useState } from "react";
import { useAuth } from "../../../contexts/AuthContext";
import { useOnboarding } from "../../../contexts/OnboardingContext";
import { saveOnboardingSemester } from "../../../hooks/semesterWrites";
import { StepNavigation } from "../ui/StepNavigation";
import { Input } from "../../ui/input";
import { Label } from "../../ui/label";

export function SemesterStep() {
  const { user, profile } = useAuth();
  const firstName = (profile.displayName || user?.displayName || "").trim().split(/\s+/)[0];
  const { state, updateSemesterData, setCreatedSemesterId, setError, nextStep } = useOnboarding();
  const [name, setName] = useState(state.semesterData.name);
  const [isSaving, setIsSaving] = useState(false);

  const handleNameChange = (value: string) => {
    setName(value);
    updateSemesterData({ name: value });
    if (state.error) setError(null);
  };

  const handleSave = async () => {
    const semesterName = name.trim();
    if (!user || !semesterName) return;

    setIsSaving(true);
    setError(null);
    try {
      const id = await saveOnboardingSemester(
        user.uid,
        semesterName,
        state.createdSemesterId,
        state.semesterData.savedName,
      );
      if (id === null) {
        setError(`Semester "${semesterName}" already exists. Please choose a different name.`);
        return;
      }

      setCreatedSemesterId(id);
      updateSemesterData({ name: semesterName, savedName: semesterName });
      nextStep();
    } catch (error) {
      console.error("Error saving semester:", error);
      setError(
        `Failed to ${state.createdSemesterId ? "rename" : "create"} semester. Please try again.`,
      );
    } finally {
      setIsSaving(false);
    }
  };

  const canContinue = name.trim() !== "";

  return (
    <div className="mx-auto max-w-lg">
      <div className="mb-8 text-center">
        <h1 className="mb-2 text-title text-foreground">
          {firstName ? `Welcome, ${firstName}` : "Welcome to Asetta"}
        </h1>
        <p className="text-muted-foreground">Start with the semester you&apos;re in.</p>
      </div>

      <div className="space-y-6">
        <div className="space-y-1.5">
          <Label htmlFor="semesterName">Semester name</Label>
          <Input
            id="semesterName"
            type="text"
            value={name}
            onChange={(e) => handleNameChange(e.target.value)}
            placeholder="Fall 2026"
            disabled={isSaving}
            required
          />
        </div>
      </div>

      <StepNavigation
        canGoNext={canContinue}
        nextLabel={state.createdSemesterId ? "Continue" : "Create semester"}
        onNext={handleSave}
        isLoading={isSaving}
      />
    </div>
  );
}
