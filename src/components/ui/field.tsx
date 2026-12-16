"use client";

import { Children, cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Input } from "./input";

type ControlProps = {
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "true" | "false";
  "aria-required"?: boolean | "true" | "false";
};

/** Solo enlazamos controles nativos o el Input del kit: sabemos que reenvían id y aria-* al DOM. */
function isLinkableControl(node: ReactNode): node is ReactElement<ControlProps> {
  if (!isValidElement(node)) return false;
  return (
    node.type === Input ||
    node.type === "input" ||
    node.type === "select" ||
    node.type === "textarea"
  );
}

/**
 * Campo de formulario: etiqueta, control, ayuda y error.
 *
 * Accesibilidad: si `htmlFor` no viene y el hijo es un `<input>`, `<select>`,
 * `<textarea>` o `<Input>` sin id, Field le asigna uno para que la etiqueta
 * quede asociada. La ayuda y el error se enlazan con `aria-describedby`, y el
 * error marca el control con `aria-invalid`. Con otros controles (selects
 * propios, switches) pasa `htmlFor` y el id a mano.
 */
export function Field({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
  className,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string | null;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const autoId = useId();
  const hintId = `${autoId}-hint`;
  const errorId = `${autoId}-error`;
  const describedBy = error ? errorId : hint ? hintId : undefined;

  let controlId = htmlFor;
  let content: ReactNode = children;
  const only = Children.count(children) === 1 ? Children.toArray(children)[0] : null;
  if (isLinkableControl(only)) {
    const existingId = only.props.id;
    controlId = htmlFor ?? existingId ?? `${autoId}-control`;
    // Solo tocamos el control si el id calza con la etiqueta (o no tenía).
    if (!existingId || existingId === controlId) {
      content = cloneElement(only, {
        id: controlId,
        "aria-describedby":
          [only.props["aria-describedby"], describedBy].filter(Boolean).join(" ") || undefined,
        "aria-invalid": error ? true : only.props["aria-invalid"],
        "aria-required": required ? true : only.props["aria-required"],
      });
    }
  }

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={controlId} className="text-xs font-medium text-muted-foreground">
        {label}
        {required && (
          <span aria-hidden className="ml-1 text-danger">
            *
          </span>
        )}
      </label>
      {content}
      {hint && !error && (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
