import { Alert, Box, Button, Stack, Title } from "@mantine/core";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useGlobalLoading } from "@/components/navigation/global-loading";
import { invalidateCachedUserAccountBooks } from "@/components/account-book-navigation/options";
import {
  getMembers,
  inviteViewer,
  cancelInvitation,
  revokeViewer,
  leaveBook,
} from "@/server/book-sharing";
import { Members, type MemberData } from "./-members";

export function MembersSection({
  accountBookId,
  onViewerRemoved,
}: {
  accountBookId: string;
  onViewerRemoved: () => Promise<void>;
}) {
  const { t } = useTranslation("bookSettings");
  const [members, setMembers] = useState<MemberData>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const loading = !members && !failed;
  useGlobalLoading(loading);
  useEffect(() => {
    let active = true;
    void getMembers({ data: { accountBookId } }).then(
      (data) => {
        if (active) setMembers(data);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [accountBookId, attempt]);
  useEffect(() => {
    if (!loading && window.location.hash === "#members")
      document.getElementById("members")?.scrollIntoView();
  }, [loading]);
  return (
    <Box component="section" id="members" style={{ overflowWrap: "anywhere" }}>
      {members ? (
        <Members
          members={members}
          onInvite={(email) => inviteViewer({ data: { accountBookId, email } })}
          onCancel={(id) => cancelInvitation({ data: { accountBookId, id } })}
          onRevoke={(id) => revokeViewer({ data: { accountBookId, id } })}
          onLeave={async () => {
            await leaveBook({ data: { accountBookId } });
            invalidateCachedUserAccountBooks();
            window.location.assign("/");
          }}
          onRefresh={async (removed) => {
            const data = await getMembers({ data: { accountBookId } });
            setMembers(data);
            if (removed) await onViewerRemoved();
          }}
        />
      ) : (
        <Stack>
          <Title order={3} size="h4">
            {t("members")}
          </Title>
          {failed && (
            <Alert role="alert" color="red">
              {t("loadFailed")}{" "}
              <Button
                variant="subtle"
                onClick={() => {
                  setFailed(false);
                  setAttempt((value) => value + 1);
                }}
              >
                {t("mutation:retry")}
              </Button>
            </Alert>
          )}
        </Stack>
      )}
    </Box>
  );
}
