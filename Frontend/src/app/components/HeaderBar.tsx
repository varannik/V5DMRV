"use client";

import React from "react";
import { HiMenuAlt1 } from "react-icons/hi";
import { useAppContext } from "@/context/AppContext";

export default function HeaderBar() {
  const { hideNav, setHideNav } = useAppContext();

    return (
      <header className="header-bar" style={{ display: 'flex', justifyContent: 'flex-end', width: '100%' }}>
        {hideNav && (
          <div style={{ marginRight: 'auto' }}>
            <HiMenuAlt1
              className="header-icon"
              style={{ fontSize: "24px", cursor: "pointer" }}
              onClick={() => setHideNav(false)}
            />
          </div>
        )}
    </header>
  );
}
