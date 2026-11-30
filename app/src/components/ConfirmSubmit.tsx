"use client";

/** A submit button that asks "are you sure?" before the form is sent. */
export function ConfirmSubmit({
  message,
  children,
  className = "danger",
}: {
  message: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      type="submit"
      className={className}
      onClick={(e) => {
        if (!confirm(message)) e.preventDefault();
      }}
    >
      {children}
    </button>
  );
}
