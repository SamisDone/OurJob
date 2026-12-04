"use client";

import { signOut } from "next-auth/react";
import { useState, useTransition } from "react";
import { LoadError } from "@/components/load-error";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api-client";
import { getQueryClient } from "@/lib/query/client";
import { settleRequests } from "@/components/shell/sign-out";

/** Deletes his account and all his data behind a confirmation, then signs him out. */
export function DeleteAccount() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const remove = () =>
    start(async () => {
      setError(null);
      try {
        await settleRequests(getQueryClient());
        await api("/api/account", { method: "DELETE", json: { confirm: "delete" } });
        getQueryClient().clear();
        await signOut({ redirect: false });
        window.location.replace("/?deleted=1");
      } catch (e) {
        setError(e instanceof Error ? e.message : "The account was not deleted. Try again.");
      }
    });
  return (
    <div className="space-y-4">
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="destructive" disabled={pending}>
            {pending ? "Deleting" : "Delete my account"}
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete your account?</AlertDialogTitle>
            <AlertDialogDescription>
              This deletes your CV files, profile, saved key, job matches, tracker and tailored CVs from OurJob. It
              cannot be undone. Download any tailored CV you want to keep first.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={remove}>
              Delete my account
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {error && <LoadError title="Your account was not deleted.">{error}</LoadError>}
    </div>
  );
}
