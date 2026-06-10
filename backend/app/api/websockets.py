from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Depends
import asyncio
from typing import Dict

router = APIRouter()

class ConnectionManager:
    def __init__(self):
        # Maps video_id to a list of active websocket connections
        self.active_connections: Dict[int, list[WebSocket]] = {}

    async def connect(self, websocket: WebSocket, video_id: int):
        await websocket.accept()
        if video_id not in self.active_connections:
            self.active_connections[video_id] = []
        self.active_connections[video_id].append(websocket)

    def disconnect(self, websocket: WebSocket, video_id: int):
        if video_id in self.active_connections:
            self.active_connections[video_id].remove(websocket)
            if not self.active_connections[video_id]:
                del self.active_connections[video_id]

    async def broadcast(self, message: str, video_id: int):
        if video_id in self.active_connections:
            for connection in self.active_connections[video_id]:
                await connection.send_text(message)

manager = ConnectionManager()

@router.websocket("/live/{video_id}")
async def websocket_endpoint(websocket: WebSocket, video_id: int):
    await manager.connect(websocket, video_id)
    try:
        while True:
            # We don't really expect to receive data from the frontend on this socket,
            # but we need to accept it to keep the connection alive
            data = await websocket.receive_text()
            print(f"Received from client on video {video_id}: {data}")
    except WebSocketDisconnect:
        manager.disconnect(websocket, video_id)
