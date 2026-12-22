from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, status

from app.api.deps import get_current_user
from app.realtime import socket_server
from app.schemas.itinerary import (
    AddItineraryItemRequest,
    ApproveStopSuggestionRequest,
    ReorderItineraryRequest,
    StopSuggestionRequest,
    SuggestionCommentRequest,
    UpdateItineraryItemRequest,
)
from app.services import budget_optimizer_service, itinerary_service
from app.services import stop_suggestion_service

router = APIRouter(prefix="/itinerary", tags=["itinerary"])


@router.post("/{trip_id}", status_code=status.HTTP_201_CREATED)
async def add_itinerary_item(
    trip_id: str,
    payload: AddItineraryItemRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    result, activity = await itinerary_service.add_item(
        trip_id=trip_id,
        requester=current_user,
        location_name=payload.location_name,
        coordinates=payload.coordinates,
        estimated_cost=float(payload.estimated_cost or 0.0),
        priority_score=int(payload.priority_score or 3),
        scheduled_time=payload.scheduled_time,
    )
    await socket_server.emit_itinerary_updated(trip_id)
    await socket_server.emit_receive_message(trip_id, activity)
    return result


@router.get("/{trip_id}")
async def get_itinerary(
    trip_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    return await itinerary_service.get_itinerary(
        trip_id=trip_id,
        requester_id=str(current_user["_id"]),
    )


@router.put("/{trip_id}/reorder")
async def reorder_itinerary(
    trip_id: str,
    payload: ReorderItineraryRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    result, activity = await itinerary_service.reorder_items(
        trip_id=trip_id,
        requester=current_user,
        ordered_item_ids=payload.ordered_item_ids,
    )
    await socket_server.emit_itinerary_updated(trip_id)
    await socket_server.emit_receive_message(trip_id, activity)
    return result


@router.get("/{trip_id}/suggestions")
async def get_stop_suggestions(
    trip_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    return await stop_suggestion_service.list_suggestions(
        trip_id=trip_id,
        requester_id=str(current_user["_id"]),
    )


@router.post("/{trip_id}/suggestions", status_code=status.HTTP_201_CREATED)
async def create_stop_suggestion(
    trip_id: str,
    payload: StopSuggestionRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    suggestion = await stop_suggestion_service.add_suggestion(
        trip_id=trip_id,
        requester=current_user,
        location_name=payload.location_name,
        coordinates=payload.coordinates,
        address=payload.address,
        estimated_cost=payload.estimated_cost,
    )
    await socket_server.emit_stop_suggestions_updated(trip_id)
    return {"suggestion": suggestion}


@router.post("/suggestions/{suggestion_id}/vote")
async def vote_for_stop_suggestion(
    suggestion_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    suggestion = await stop_suggestion_service.vote_suggestion(
        suggestion_id=suggestion_id,
        requester_id=str(current_user["_id"]),
    )
    await socket_server.emit_stop_suggestions_updated(str(suggestion["tripId"]))
    return {"suggestion": suggestion}


@router.post("/suggestions/{suggestion_id}/comments")
async def comment_on_stop_suggestion(
    suggestion_id: str,
    payload: SuggestionCommentRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    suggestion = await stop_suggestion_service.add_comment(
        suggestion_id=suggestion_id,
        requester=current_user,
        text=payload.text,
    )
    await socket_server.emit_stop_suggestions_updated(str(suggestion["tripId"]))
    return {"suggestion": suggestion}


@router.post("/suggestions/{suggestion_id}/approve")
async def approve_stop_suggestion(
    suggestion_id: str,
    payload: ApproveStopSuggestionRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    result = await stop_suggestion_service.approve_suggestion(
        suggestion_id=suggestion_id,
        requester=current_user,
        scheduled_time=payload.scheduled_time,
        estimated_cost=payload.estimated_cost,
    )
    trip_id = str(result["suggestion"]["tripId"])
    await socket_server.emit_itinerary_updated(trip_id)
    await socket_server.emit_stop_suggestions_updated(trip_id)
    return result


@router.post("/suggestions/{suggestion_id}/reject")
async def reject_stop_suggestion(
    suggestion_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    suggestion = await stop_suggestion_service.reject_suggestion(
        suggestion_id=suggestion_id,
        requester=current_user,
    )
    await socket_server.emit_stop_suggestions_updated(str(suggestion["tripId"]))
    return {"suggestion": suggestion}


@router.put("/{item_id}")
async def update_itinerary_item(
    item_id: str,
    payload: UpdateItineraryItemRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    result, trip_id, activity = await itinerary_service.update_item(
        item_id=item_id,
        requester=current_user,
        updates=payload.model_dump(exclude_unset=True),
    )
    await socket_server.emit_itinerary_updated(trip_id)
    await socket_server.emit_receive_message(trip_id, activity)
    return result


@router.patch("/{item_id}/toggle-visited")
async def toggle_visited_status(
    item_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    item, trip_id, should_optimize = await itinerary_service.toggle_visited(
        item_id=item_id,
        requester_id=str(current_user["_id"]),
    )
    if should_optimize:
        opt_result = await budget_optimizer_service.run_budget_optimizer(trip_id)
        await socket_server.emit_optimizer_result(trip_id, opt_result)
    await socket_server.emit_itinerary_updated(trip_id)
    return item


@router.delete("/{item_id}")
async def delete_itinerary_item(
    item_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    result, trip_id, activity = await itinerary_service.delete_item(
        item_id=item_id,
        requester=current_user,
    )
    await socket_server.emit_itinerary_updated(trip_id)
    await socket_server.emit_receive_message(trip_id, activity)
    return result
