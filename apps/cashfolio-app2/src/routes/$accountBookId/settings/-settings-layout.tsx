import { Box, Divider, Flex, Stack, Title } from "@mantine/core";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { PageShell } from "@/components/layout/page-shell";
import { TopPageHeader } from "@/components/layout/top-page-header";

export function SettingsLayout({
  general,
  children,
}: {
  general: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation("assetClasses");
  return (
    <PageShell style={{ overflowY: "auto" }}>
      <Flex
        direction="column"
        maw={744}
        w="100%"
        mx="auto"
        gap={{ base: "xl", sm: 48 }}
        pb="lg"
      >
        <Box>
          <TopPageHeader
            heading={<Title order={2}>{t("bookSettings")}</Title>}
          />
          <Stack>
            <Title order={3} size="h4">
              {t("general")}
            </Title>
            <Divider />
            {general}
          </Stack>
        </Box>
        {children}
      </Flex>
    </PageShell>
  );
}
