"use client";

import { Button, Typography } from "antd";
import NextLink from "next/link";

const { Title, Paragraph } = Typography;

export default function UnauthorizedPage() {
  return (
    <div style={{ padding: "4rem", textAlign: "center", maxWidth: 480, margin: "0 auto" }}>
      <Title level={2}>Access denied</Title>
      <Paragraph>You do not have permission to view this page.</Paragraph>
      <NextLink href="/login">
        <Button type="primary">Back to login</Button>
      </NextLink>
    </div>
  );
}
