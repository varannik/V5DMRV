"use client";

import React, { ReactNode } from "react";
import { Layout } from "antd";

const { Content } = Layout;

interface ContentAreaProps {
  children: ReactNode;
}

export default function ContentArea({ children }: ContentAreaProps) {
  return (
    <Content
      style={{
        padding: 0,
        background: "transparent",
        height: "100%",
      }}
    >
      {children}
    </Content>
  );
}
