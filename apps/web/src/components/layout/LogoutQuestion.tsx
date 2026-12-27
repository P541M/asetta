import ConfirmationModal from "../common/ConfirmationModal";

interface LogoutQuestionProps {
  isOpen: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/** Asks before logging out when this browser still holds changes that haven't reached the server. */
const LogoutQuestion = ({ isOpen, onCancel, onConfirm }: LogoutQuestionProps) => (
  <ConfirmationModal
    isOpen={isOpen}
    onClose={onCancel}
    onConfirm={onConfirm}
    title="Log out without saving?"
    message="Some of your changes aren't saved yet. Logging out deletes them."
    cancelText="Stay logged in"
    confirmText="Log out anyway"
    isDestructive
  />
);

export default LogoutQuestion;
