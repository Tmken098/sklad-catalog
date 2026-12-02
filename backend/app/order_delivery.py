"""PDF-формы заявок и отправка их администратору по SMTP."""

from __future__ import annotations

import logging
import os
import smtplib
import ssl
from email.message import EmailMessage
from decimal import Decimal
from io import BytesIO
from pathlib import Path
from xml.sax.saxutils import escape as xml_escape

from dotenv import load_dotenv
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)
from sqlalchemy.orm import Session

from . import models
from .database import BASE_DIR

load_dotenv(BASE_DIR / ".env", override=False)
logger = logging.getLogger(__name__)


class DeliveryConfigurationError(Exception):
    """SMTP is not configured or has an inconsistent configuration."""


def _pdf_font_path() -> Path:
    configured = os.getenv("PDF_FONT_PATH", "").strip()
    candidates = [
        Path(configured) if configured else None,
        Path(r"C:\Windows\Fonts\arial.ttf"),
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
        Path("/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf"),
    ]
    for candidate in candidates:
        if candidate and candidate.is_file():
            return candidate
    raise DeliveryConfigurationError(
        "Не найден шрифт с поддержкой кириллицы. Укажите PDF_FONT_PATH в backend/.env."
    )


def _register_font() -> str:
    font_name = "OrderUnicode"
    if font_name not in pdfmetrics.getRegisteredFontNames():
        pdfmetrics.registerFont(TTFont(font_name, str(_pdf_font_path())))
    return font_name


def _money(value) -> str:
    return f"{value:,.2f}".replace(",", " ") + " сом"


def generate_order_pdf(order: models.Order) -> bytes:
    """Создать A4 PDF в памяти, с Unicode-шрифтом и таблицей с переносами."""
    font_name = _register_font()
    output = BytesIO()
    doc = SimpleDocTemplate(
        output,
        pagesize=A4,
        rightMargin=17 * mm,
        leftMargin=17 * mm,
        topMargin=17 * mm,
        bottomMargin=18 * mm,
        title=f"Заявка № {order.id:06d}",
        author="Склад",
    )
    base = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "OrderTitle", parent=base["Title"], fontName=font_name, fontSize=19,
        leading=24, alignment=TA_LEFT, textColor=colors.HexColor("#25233a"),
        spaceAfter=5 * mm,
    )
    heading_style = ParagraphStyle(
        "OrderHeading", parent=base["Heading2"], fontName=font_name, fontSize=11,
        leading=15, textColor=colors.HexColor("#25233a"), spaceBefore=4 * mm,
        spaceAfter=2 * mm,
    )
    body_style = ParagraphStyle(
        "OrderBody", parent=base["BodyText"], fontName=font_name, fontSize=9,
        leading=13, textColor=colors.HexColor("#292936"),
    )
    cell_style = ParagraphStyle(
        "OrderCell", parent=body_style, fontSize=8, leading=11,
    )
    header_style = ParagraphStyle(
        "OrderCellHeader", parent=cell_style, textColor=colors.white,
    )
    right_style = ParagraphStyle("OrderCellRight", parent=cell_style, alignment=TA_RIGHT)

    story = [
        Paragraph("Название магазина / компании", title_style),
        Paragraph("Логотип · контакты · адрес", body_style),
        Spacer(1, 6 * mm),
        Paragraph(f"Заявка № {order.id:06d}", heading_style),
        Paragraph(
            f"Дата и время: {order.created_at:%d.%m.%Y %H:%M}<br/>"
            f"Клиент: {xml_escape(order.shop_name)}<br/>"
            f"Телефон: {xml_escape(order.phone)}",
            body_style,
        ),
        Spacer(1, 5 * mm),
    ]

    headers = ["№", "Наименование товара", "Кол-во", "Цена", "Сумма"]
    table_data = [[Paragraph(xml_escape(label), header_style) for label in headers]]
    total_amount = Decimal("0.00")
    total_quantity = 0
    for index, item in enumerate(order.items, start=1):
        unit_price = Decimal(item.price)
        subtotal = unit_price * item.quantity
        total_amount += subtotal
        total_quantity += item.quantity
        table_data.append([
            Paragraph(str(index), cell_style),
            Paragraph(xml_escape(item.product_name), cell_style),
            Paragraph(str(item.quantity), cell_style),
            Paragraph(_money(unit_price), right_style),
            Paragraph(_money(subtotal), right_style),
        ])

    table = Table(table_data, colWidths=[10 * mm, 75 * mm, 18 * mm, 31 * mm, 34 * mm], repeatRows=1)
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#6a3df0")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("ALIGN", (2, 1), (2, -1), "CENTER"),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 7),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f5f3fb")]),
        ("LINEBELOW", (0, 0), (-1, 0), 0.5, colors.HexColor("#6a3df0")),
        ("LINEBELOW", (0, 1), (-1, -1), 0.25, colors.HexColor("#e4e1ed")),
    ]))
    story.extend([
        table,
        Spacer(1, 5 * mm),
        Paragraph(f"Общее количество товаров: {total_quantity}", body_style),
        Paragraph(f"Итоговая сумма: {_money(total_amount)}", heading_style),
        Spacer(1, 10 * mm),
        Paragraph("Примечания", heading_style),
        Paragraph(xml_escape(order.comment) or "Место для дополнительной информации", body_style),
    ])

    def draw_footer(canvas, _document):
        canvas.saveState()
        canvas.setFont(font_name, 8)
        canvas.setFillColor(colors.HexColor("#777482"))
        canvas.drawRightString(A4[0] - 17 * mm, 10 * mm, f"Страница {_document.page}")
        canvas.restoreState()

    doc.build(story, onFirstPage=draw_footer, onLaterPages=draw_footer)
    return output.getvalue()


def send_order_email(order: models.Order, pdf_data: bytes) -> None:
    host = os.getenv("SMTP_HOST", "").strip()
    recipient = os.getenv("ADMIN_EMAIL", "").strip()
    sender = os.getenv("SMTP_FROM", "").strip()
    username = os.getenv("SMTP_USERNAME", "").strip()
    password = os.getenv("SMTP_PASSWORD", "").replace(" ", "")
    if not host or not recipient or not sender:
        raise DeliveryConfigurationError("Почтовый сервер не настроен.")
    if bool(username) != bool(password):
        raise DeliveryConfigurationError("Проверьте SMTP_USERNAME и SMTP_PASSWORD.")

    port = int(os.getenv("SMTP_PORT", "587"))
    use_ssl = os.getenv("SMTP_USE_SSL", "false").strip().lower() in {"1", "true", "yes"}
    use_tls = os.getenv("SMTP_USE_TLS", "true").strip().lower() in {"1", "true", "yes"}
    if use_ssl and use_tls:
        raise DeliveryConfigurationError("Выберите SMTP_USE_SSL или SMTP_USE_TLS.")

    total = sum(
        (Decimal(item.price) * item.quantity for item in order.items),
        start=Decimal("0.00"),
    )
    message = EmailMessage()
    message["Subject"] = f"Новая заявка № {order.id:06d}"
    message["From"] = sender
    message["To"] = recipient
    message.set_content(
        f"Поступила заявка № {order.id:06d}.\n"
        f"Клиент: {order.shop_name}\nТелефон: {order.phone}\n"
        f"Сумма: {_money(total)}\n"
    )
    message.add_attachment(
        pdf_data,
        maintype="application",
        subtype="pdf",
        filename=f"order_{order.id:06d}.pdf",
    )

    smtp_class = smtplib.SMTP_SSL if use_ssl else smtplib.SMTP
    kwargs = {"context": ssl.create_default_context()} if use_ssl else {}
    with smtp_class(host, port, timeout=20, **kwargs) as smtp:
        if not use_ssl:
            smtp.ehlo()
            if use_tls:
                smtp.starttls(context=ssl.create_default_context())
                smtp.ehlo()
        if username:
            smtp.login(username, password)
        smtp.send_message(message)

