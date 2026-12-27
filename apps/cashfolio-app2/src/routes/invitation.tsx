import { createFileRoute } from "@tanstack/react-router";
import {
  Alert,
  Button,
  Container,
  Paper,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { useEffect, useState } from "react";
import { createDocumentTitleHead } from "@/shared/navigation/document-title";
import { getAuthenticationStatus } from "@/server/authentication";
import { acceptInvitation } from "@/server/book-sharing";
import { invalidateCachedUserAccountBooks } from "@/components/account-book-navigation/options";

export const Route = createFileRoute("/invitation")({
  loader: () => getAuthenticationStatus(),
  head: () => createDocumentTitleHead("Account Book Invitation"),
  component: Invitation,
});

const pendingKey = "cashfolio:pending-invitation";
function Invitation() {
  const signedIn = Route.useLoaderData();
  const [token, setToken] = useState<string>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    // Keep the secret out of request URLs, referrers, and identity-provider redirects.
    const fragment = window.location.hash.slice(1);
    const value = fragment || sessionStorage.getItem(pendingKey) || "";
    sessionStorage.removeItem(pendingKey);
    setToken(
      (previous) => previous ?? (/^[\w-]{43}$/.test(value) ? value : ""),
    );
  }, []);
  async function accept(token: string) {
    setBusy(true);
    try {
      const accountBookId = await acceptInvitation({ data: { token } });
      invalidateCachedUserAccountBooks();
      window.location.replace("/" + encodeURIComponent(accountBookId));
    } catch {
      setError(
        "Check that you’re signed in with the invited, verified email address. If the link has expired or was already used, ask the Owner for a new one.",
      );
      setBusy(false);
    }
  }
  return (
    <Container size="xs" py="xl">
      <Paper withBorder p="lg">
        <Stack>
          <Title order={2}>Account Book Invitation</Title>
          {token === "" ? (
            <Alert color="red">
              Open the complete invitation link from the Owner.
            </Alert>
          ) : (
            <>
              <Text>
                Accept to join as a Viewer. You’ll be able to browse the book
                and run reports. Sign in with the email address the Owner
                invited.
              </Text>
              {error && (
                <Alert color="red" role="alert">
                  {error}
                </Alert>
              )}
              {signedIn && (
                <Button
                  disabled={!token}
                  loading={busy}
                  onClick={() => token && void accept(token)}
                >
                  Accept Invitation
                </Button>
              )}
              <Button
                variant={signedIn ? "default" : "filled"}
                disabled={!token || busy}
                onClick={() => {
                  if (!token) return;
                  sessionStorage.setItem(pendingKey, token);
                  window.location.assign("/api/logto/sign-in?invitation=1");
                }}
              >
                {signedIn ? "Sign In With Another Email" : "Sign In"}
              </Button>
            </>
          )}
        </Stack>
      </Paper>
    </Container>
  );
}
