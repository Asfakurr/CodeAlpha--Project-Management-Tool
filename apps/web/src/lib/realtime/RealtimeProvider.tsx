import { RealtimeEventSchema, type RealtimeEvent } from "@apm/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { io, type Socket } from "socket.io-client";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../features/auth/AuthContext";
import { queryKeys } from "../../lib/queryKeys";
import { getNotificationMessage, getNotificationTitle } from "../../lib/notifications";
import { useToast } from "../toast/ToastContext";
import { RealtimeContext } from "./RealtimeContext";
import { createRealtimeConnectionOptions, resolveRealtimeSocketUrl } from "./socket";

function getBoardIdFromPathname(pathname: string): string | null {
  const segments = pathname.split("/").filter(Boolean);
  const boardsIndex = segments.indexOf("boards");
  if (boardsIndex === -1) {
    return null;
  }
  const boardId = segments[boardsIndex + 1];
  return boardId ?? null;
}

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const boardId = getBoardIdFromPathname(location.pathname);
  const userId = user?.id ?? null;
  const socketRef = useRef<Socket | null>(null);
  const boardIdRef = useRef<string | null>(null);
  const [socket, setSocket] = useState<Socket | null>(null);

  useEffect(() => {
    boardIdRef.current = boardId;
  }, [boardId]);

  const handleRealtimeEvent = useCallback(
    (event: RealtimeEvent) => {
      switch (event.type) {
        case "task:created":
        case "task:updated":
        case "task:moved":
        case "task:deleted":
        case "comment:created":
        case "comment:deleted":
        case "column:created":
        case "column:updated":
        case "column:deleted":
          void (async () => {
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all }),
              queryClient.invalidateQueries({ queryKey: queryKeys.boards.all }),
            ]);
          })();
          return;
        case "notification:new": {
          const notification = event.notification;
          if (notification.recipientId !== userId) {
            return;
          }
          void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all });
          pushToast({
            title: getNotificationTitle(notification.type),
            message: getNotificationMessage(notification.type),
            variant: "info",
          });
          return;
        }
        case "project:member_removed": {
          void (async () => {
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: queryKeys.projects.all }),
              queryClient.invalidateQueries({ queryKey: queryKeys.boards.all }),
              queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all }),
            ]);
          })();
          if (event.userId === userId) {
            const activeBoardId = boardIdRef.current;
            const activeSocket = socketRef.current;
            if (activeSocket && activeBoardId) {
              activeSocket.emit("board:leave", { boardId: activeBoardId });
            }
            navigate("/projects", { replace: true });
          }
          return;
        }
      }
    },
    [queryClient, userId, pushToast, navigate],
  );

  useEffect(() => {
    if (!userId) {
      return;
    }

    const realtimeSocket = io(resolveRealtimeSocketUrl(), createRealtimeConnectionOptions());
    socketRef.current = realtimeSocket;

    const handleRealtimeMessage = (eventName: string, ...args: unknown[]) => {
      const parsed = RealtimeEventSchema.safeParse(args[0]);
      if (!parsed.success) {
        return;
      }
      handleRealtimeEvent(parsed.data);
    };

    realtimeSocket.onAny(handleRealtimeMessage);

    const handleConnect = () => {
      setSocket(realtimeSocket);
      const currentBoardId = boardIdRef.current;
      if (currentBoardId) {
        realtimeSocket.emit("board:join", { boardId: currentBoardId });
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.boards.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all });
    };

    const handleDisconnect = () => {
      setSocket(null);
    };

    realtimeSocket.on("connect", handleConnect);
    realtimeSocket.on("disconnect", handleDisconnect);

    return () => {
      realtimeSocket.offAny(handleRealtimeMessage);
      realtimeSocket.off("connect", handleConnect);
      realtimeSocket.off("disconnect", handleDisconnect);
      realtimeSocket.disconnect();
      socketRef.current = null;
    };
  }, [userId, queryClient, handleRealtimeEvent]);

  useEffect(() => {
    const activeSocket = socket;
    if (!activeSocket || !boardId) {
      return;
    }
    activeSocket.emit("board:join", { boardId });
    return () => {
      activeSocket.emit("board:leave", { boardId });
    };
  }, [socket, boardId]);

  const contextValue = useMemo(() => ({ socket }), [socket]);

  return <RealtimeContext.Provider value={contextValue}>{children}</RealtimeContext.Provider>;
}
