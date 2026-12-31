from fastapi import APIRouter, Query, Request

from app.api.admin.audit import record_admin_audit
from app.api.admin.content_common import (
    PostReaderDependency,
    PostWriterDependency,
    content_response,
    decrypt_content_payload,
    not_found,
    slug_conflict,
    unprocessable_entity,
    validate_decrypted_payload,
)
from app.api.admin.dependencies import (
    AdminContentEncryptionDependency,
    AdminCsrfDependency,
)
from app.api.dependencies import (
    CodeComponentServiceDependency,
    EncryptionSessionManagerDependency,
    LogServiceDependency,
    RequestTransactionDependency,
)
from app.schemas.content import (
    AdminCodeComponentItem,
    AdminCodeComponentListResponse,
    CodeComponentCreateRequest,
    CodeComponentUpdateRequest,
)
from app.schemas.encryption import EncryptedApiRequest, EncryptedApiResponse
from app.schemas.pagination import PAGE_OFFSET_MAX
from app.services.code_components import (
    AdminCodeComponentRead,
    CodeComponentKeyExistsError,
    CodeComponentNotFoundError,
    CreateCodeComponentCommand,
    UpdateCodeComponentCommand,
)
from app.services.content_errors import ContentValidationError
from app.services.update_commands import UNSET

router = APIRouter(prefix="/code-components", tags=["admin-code-components"])


@router.get("", response_model=EncryptedApiResponse)
async def list_code_components(
    _: PostReaderDependency,
    __: AdminContentEncryptionDependency,
    request: Request,
    service: CodeComponentServiceDependency,
    encryption_manager: EncryptionSessionManagerDependency,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0, le=PAGE_OFFSET_MAX),
) -> EncryptedApiResponse:
    components = await service.list_admin_components(limit=limit, offset=offset)
    return await content_response(
        AdminCodeComponentListResponse(
            items=[
                AdminCodeComponentItem.model_validate(item) for item in components
            ],
        ),
        request=request,
        encryption_manager=encryption_manager,
    )


@router.post("", response_model=EncryptedApiResponse)
async def create_code_component(
    payload: EncryptedApiRequest,
    current_user: PostWriterDependency,
    request: Request,
    _transaction: RequestTransactionDependency,
    _: AdminCsrfDependency,
    service: CodeComponentServiceDependency,
    encryption_manager: EncryptionSessionManagerDependency,
    logs: LogServiceDependency,
) -> EncryptedApiResponse:
    decrypted_payload = await decrypt_content_payload(
        payload,
        request=request,
        encryption_manager=encryption_manager,
    )
    component_payload = validate_decrypted_payload(
        CodeComponentCreateRequest,
        decrypted_payload,
    )
    try:
        component = await service.create_component(
            CreateCodeComponentCommand(
                key=component_payload.key,
                title=component_payload.title,
                description=component_payload.description,
                category=component_payload.category,
                chrome=component_payload.chrome,
                html=component_payload.html,
                css=component_payload.css,
                js=component_payload.js,
                js_module=component_payload.js_module,
                external_styles=component_payload.external_styles,
                external_scripts=component_payload.external_scripts,
                height=component_payload.height,
                inherit_theme=component_payload.inherit_theme,
                author_id=current_user.id,
            ),
        )
    except CodeComponentKeyExistsError as exc:
        raise slug_conflict("code component key already exists") from exc
    except ContentValidationError as exc:
        raise unprocessable_entity(str(exc)) from exc

    await record_admin_audit(
        logs=logs,
        request=request,
        actor=current_user,
        action="code_component.create",
        entity_type="code_component",
        entity_id=component.id,
        after_json=code_component_audit_payload(component),
    )
    return await _transaction.commit_result(
        await content_response(
            AdminCodeComponentItem.model_validate(component),
            request=request,
            encryption_manager=encryption_manager,
        ),
    )


@router.get("/{component_id}", response_model=EncryptedApiResponse)
async def get_code_component(
    component_id: int,
    _: PostReaderDependency,
    __: AdminContentEncryptionDependency,
    request: Request,
    service: CodeComponentServiceDependency,
    encryption_manager: EncryptionSessionManagerDependency,
) -> EncryptedApiResponse:
    try:
        component = await service.get_admin_component(component_id)
    except CodeComponentNotFoundError as exc:
        raise not_found("code component not found") from exc

    return await content_response(
        AdminCodeComponentItem.model_validate(component),
        request=request,
        encryption_manager=encryption_manager,
    )


@router.patch("/{component_id}", response_model=EncryptedApiResponse)
async def update_code_component(
    component_id: int,
    payload: EncryptedApiRequest,
    _: AdminCsrfDependency,
    current_user: PostWriterDependency,
    request: Request,
    _transaction: RequestTransactionDependency,
    service: CodeComponentServiceDependency,
    encryption_manager: EncryptionSessionManagerDependency,
    logs: LogServiceDependency,
) -> EncryptedApiResponse:
    decrypted_payload = await decrypt_content_payload(
        payload,
        request=request,
        encryption_manager=encryption_manager,
    )
    component_payload = validate_decrypted_payload(
        CodeComponentUpdateRequest,
        decrypted_payload,
    )
    try:
        component = await service.update_component(
            component_id=component_id,
            command=update_code_component_command(component_payload),
        )
    except CodeComponentNotFoundError as exc:
        raise not_found("code component not found") from exc
    except CodeComponentKeyExistsError as exc:
        raise slug_conflict("code component key already exists") from exc
    except ContentValidationError as exc:
        raise unprocessable_entity(str(exc)) from exc

    await record_admin_audit(
        logs=logs,
        request=request,
        actor=current_user,
        action="code_component.update",
        entity_type="code_component",
        entity_id=component.id,
        after_json={
            **code_component_audit_payload(component),
            "changed_fields": sorted(component_payload.model_fields_set),
        },
    )
    return await _transaction.commit_result(
        await content_response(
            AdminCodeComponentItem.model_validate(component),
            request=request,
            encryption_manager=encryption_manager,
        ),
    )


@router.delete("/{component_id}", response_model=EncryptedApiResponse)
async def delete_code_component(
    component_id: int,
    _: AdminCsrfDependency,
    __: AdminContentEncryptionDependency,
    current_user: PostWriterDependency,
    request: Request,
    _transaction: RequestTransactionDependency,
    service: CodeComponentServiceDependency,
    encryption_manager: EncryptionSessionManagerDependency,
    logs: LogServiceDependency,
) -> EncryptedApiResponse:
    try:
        component = await service.delete_component(component_id)
    except CodeComponentNotFoundError as exc:
        raise not_found("code component not found") from exc

    await record_admin_audit(
        logs=logs,
        request=request,
        actor=current_user,
        action="code_component.delete",
        entity_type="code_component",
        entity_id=component.id,
        after_json={**code_component_audit_payload(component), "deleted": True},
    )
    return await _transaction.commit_result(
        await content_response(
            AdminCodeComponentItem.model_validate(component),
            request=request,
            encryption_manager=encryption_manager,
        ),
    )


def update_code_component_command(
    payload: CodeComponentUpdateRequest,
) -> UpdateCodeComponentCommand:
    fields = payload.model_fields_set
    return UpdateCodeComponentCommand(
        key=payload.key if "key" in fields else UNSET,
        title=payload.title if "title" in fields else UNSET,
        description=payload.description if "description" in fields else UNSET,
        category=payload.category if "category" in fields else UNSET,
        chrome=payload.chrome if "chrome" in fields else UNSET,
        html=payload.html if "html" in fields else UNSET,
        css=payload.css if "css" in fields else UNSET,
        js=payload.js if "js" in fields else UNSET,
        js_module=payload.js_module if "js_module" in fields else UNSET,
        external_styles=(
            payload.external_styles if "external_styles" in fields else UNSET
        ),
        external_scripts=(
            payload.external_scripts if "external_scripts" in fields else UNSET
        ),
        height=payload.height if "height" in fields else UNSET,
        inherit_theme=payload.inherit_theme if "inherit_theme" in fields else UNSET,
    )


def code_component_audit_payload(
    component: AdminCodeComponentRead,
) -> dict[str, object]:
    return {
        "key": component.key,
        "category": component.category,
        "chrome": component.chrome,
    }
