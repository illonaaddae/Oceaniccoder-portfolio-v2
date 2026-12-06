import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { takeLoginReturn } from "@/services/api/session";

/**
 * Finishes the trip to the dashboard after GitHub sign-in: Static Web Apps
 * lands the admin on "/", so once the admin session is known, the page the
 * sign-in button noted is opened. Renders nothing.
 */
export default function LoginReturn({ isAdmin }: { isAdmin: boolean }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();

  useEffect(() => {
    if (!isAdmin) return;
    const to = takeLoginReturn();
    if (to && to !== pathname) navigate(to, { replace: true });
    // Runs when the session is first known; later route changes don't matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  return null;
}
