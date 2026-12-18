"""Mounted under both a campaign and a world address (main.py WORLD_CONTENT_ROUTERS), so no prefix here."""
from typing import List

from fastapi import APIRouter, Depends, File, UploadFile, status
from sqlalchemy.orm import Session

from auth.models import User
from gm.worlds.access import scope_world_id
from shared.database import get_db
from shared.dependencies import get_current_user

from . import links, members, service
from .schemas import (
    LinkedOrganizationResponse, LinkedType, MemberCreate, MemberOrder, MemberResponse, MemberUpdate, OrganizationCreate,
    OrganizationResponse, OrganizationUpdate, PersonType,
)

router = APIRouter(tags=["GM Campaign Tools - Organizations"])


@router.get("", response_model=List[OrganizationResponse])
def list_organizations(world: int = Depends(scope_world_id), db: Session = Depends(get_db),
                       current_user: User = Depends(get_current_user)):
    return service.list_organizations(db, world, current_user.id)


@router.post("", response_model=OrganizationResponse, status_code=status.HTTP_201_CREATED)
def create_organization(data: OrganizationCreate, world: int = Depends(scope_world_id), db: Session = Depends(get_db),
                        current_user: User = Depends(get_current_user)):
    return service.create_organization(db, world, data, current_user.id)


@router.get("/{organization_id}", response_model=OrganizationResponse)
def get_organization(organization_id: int, world: int = Depends(scope_world_id), db: Session = Depends(get_db),
                     current_user: User = Depends(get_current_user)):
    return service.get_organization(db, world, organization_id, current_user.id)


@router.put("/{organization_id}", response_model=OrganizationResponse)
def update_organization(organization_id: int, data: OrganizationUpdate, world: int = Depends(scope_world_id),
                        db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return service.update_organization(db, world, organization_id, data, current_user.id)


@router.delete("/{organization_id}", status_code=status.HTTP_200_OK)
def delete_organization(organization_id: int, world: int = Depends(scope_world_id), db: Session = Depends(get_db),
                        current_user: User = Depends(get_current_user)):
    return service.delete_organization(db, world, organization_id, current_user.id)


@router.post("/{organization_id}/image", response_model=OrganizationResponse)
async def upload_emblem(organization_id: int, file: UploadFile = File(...), world: int = Depends(scope_world_id),
                        db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await service.upload_emblem(db, world, organization_id, file, current_user.id)


@router.delete("/{organization_id}/image", response_model=OrganizationResponse)
def delete_emblem(organization_id: int, world: int = Depends(scope_world_id), db: Session = Depends(get_db),
                  current_user: User = Depends(get_current_user)):
    return service.delete_emblem(db, world, organization_id, current_user.id)


# ── Places and events: made from the organization by /api/anchors/organization/… ─

@router.get("/linked/{content_type}/{content_id}", response_model=List[LinkedOrganizationResponse])
def list_linked_organizations(content_type: LinkedType, content_id: int, world: int = Depends(scope_world_id),
                              db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """The organizations a location or an event is linked to."""
    return links.list_linked_organizations(db, world, content_type, content_id, current_user.id)


# ── Members (members.py) ──────────────────────────────────────────────────────

@router.get("/memberships/{person_type}/{person_id}", response_model=List[MemberResponse])
def list_memberships(person_type: PersonType, person_id: int, world: int = Depends(scope_world_id),
                     db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """The organizations an NPC or a character belongs to."""
    return members.list_memberships(db, world, person_type, person_id, current_user.id)


@router.get("/{organization_id}/members", response_model=List[MemberResponse])
def list_members(organization_id: int, world: int = Depends(scope_world_id), db: Session = Depends(get_db),
                 current_user: User = Depends(get_current_user)):
    return members.list_members(db, world, organization_id, current_user.id)


@router.post("/{organization_id}/members", response_model=MemberResponse, status_code=status.HTTP_201_CREATED)
def add_member(organization_id: int, data: MemberCreate, world: int = Depends(scope_world_id),
               db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return members.add_member(db, world, organization_id, data, current_user.id)


# Before /{member_id}: "order" is not a member id.
@router.put("/{organization_id}/members/order", response_model=List[MemberResponse])
def reorder_members(organization_id: int, data: MemberOrder, world: int = Depends(scope_world_id),
                    db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return members.reorder_members(db, world, organization_id, data.member_ids, current_user.id)


@router.put("/{organization_id}/members/{member_id}", response_model=MemberResponse)
def update_member(organization_id: int, member_id: int, data: MemberUpdate, world: int = Depends(scope_world_id),
                  db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return members.update_member(db, world, organization_id, member_id, data, current_user.id)


@router.delete("/{organization_id}/members/{member_id}", status_code=status.HTTP_200_OK)
def remove_member(organization_id: int, member_id: int, world: int = Depends(scope_world_id),
                  db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return members.remove_member(db, world, organization_id, member_id, current_user.id)
