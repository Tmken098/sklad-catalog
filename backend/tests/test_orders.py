"""Integration checks for order persistence, PDF generation, and delivery retries."""

from __future__ import annotations

import tempfile
import unittest
import re
import os
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import create_engine, func, inspect, select, text
from sqlalchemy.orm import sessionmaker

from app import main, models, schemas
from app.database import Base
from app.order_delivery import generate_order_pdf, send_order_email
from app.security import require_admin


class OrderFlowTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        db_path = Path(self.temp_dir.name) / "orders-test.db"
        self.pdf_dir_patcher = patch(
            "app.main.ORDER_PDF_DIR", Path(self.temp_dir.name) / "private" / "pdfs"
        )
        self.pdf_dir_patcher.start()
        self.engine = create_engine(
            f"sqlite:///{db_path}", connect_args={"check_same_thread": False}
        )
        Base.metadata.create_all(self.engine)
        self.Session = sessionmaker(bind=self.engine, autoflush=False)
        with self.Session() as db:
            category = models.Category(name="Тестовая")
            db.add(category)
            db.flush()
            db.add(models.Product(
                name="Гайка М8",
                description="",
                price="12.50",
                unit="шт",
                in_stock=True,
                stock_quantity=100,
                category_id=category.id,
            ))
            db.add(models.Product(
                name="Трос",
                description="",
                price="5.25",
                unit="м",
                in_stock=True,
                stock_quantity=100,
                category_id=category.id,
            ))
            db.commit()

    def tearDown(self):
        self.engine.dispose()
        self.temp_dir.cleanup()
        self.pdf_dir_patcher.stop()

    def make_request(self, *, client_name="Айжан", phone="+996 555 123 456", items=None):
        return schemas.OrderIn(
            client_name=client_name,
            phone=phone,
            items=items or [
                schemas.OrderItemIn(product_id=1, quantity=2),
                schemas.OrderItemIn(product_id=2, quantity=3),
            ],
        )

    def order_count(self):
        with self.Session() as db:
            return db.scalar(select(func.count()).select_from(models.Order))

    def test_server_prices_idempotency_and_email_retry(self):
        # Даже переданная клиентом фиктивная цена игнорируется схемой API.
        request = schemas.OrderIn.model_validate({
            "client_name": "Айжан",
            "phone": "+996 555 123 456",
            "price": "0.01",
            "items": [
                {"product_id": 1, "quantity": 2, "price": "0.01"},
                {"product_id": 2, "quantity": 3, "price": "0.02"},
            ],
        })
        with self.Session() as db, patch(
            "app.main.send_order_email", side_effect=OSError("test mail outage")
        ) as send:
            first = main.create_order(request, db, "test-idempotency-key", ("admin", "test-admin"))
            self.assertEqual(first.total_amount, 40.75)
            self.assertTrue(first.pdf_generated)
            self.assertFalse(first.email_sent)
            self.assertIn("Заявка сохранена", first.notification_message)
            self.assertTrue(send.call_args.args[1].startswith(b"%PDF-"))

        self.assertEqual(self.order_count(), 1)
        saved_pdf = Path(self.temp_dir.name) / "private" / "pdfs" / "order_000001.pdf"
        self.assertTrue(saved_pdf.is_file())
        with self.Session() as db, patch("app.main.send_order_email") as send:
            retry = main.create_order(request, db, "test-idempotency-key", ("admin", "test-admin"))
            self.assertEqual(retry.id, first.id)
            self.assertTrue(retry.email_sent)
            send.assert_called_once()
        self.assertEqual(self.order_count(), 1)

        with self.Session() as db, patch("app.main.send_order_email") as send:
            sent = main.resend_order_email(first.id, db, "test-admin")
            self.assertTrue(sent.email_sent)
            send.assert_called_once()
        self.assertEqual(self.order_count(), 1)

    def test_reused_key_with_different_order_is_rejected(self):
        with self.Session() as db, patch("app.main.send_order_email"):
            first = main.create_order(self.make_request(), db, "same-key", ("admin", "test-admin"))
            changed = self.make_request(phone="+996 700 000 000")
            with self.assertRaises(HTTPException) as error:
                main.create_order(changed, db, "same-key", ("admin", "test-admin"))
            self.assertEqual(error.exception.status_code, 409)
            self.assertEqual(first.total_amount, 40.75)
        self.assertEqual(self.order_count(), 1)

    def test_admin_search_pagination_detail_status_and_saved_pdf(self):
        with self.Session() as db, patch("app.main.send_order_email"):
            created = main.create_order(self.make_request(), db, "admin-view-key", ("admin", "test-admin"))
            newer = main.create_order(
                self.make_request(client_name="Бакыт", phone="+996 700 555 555"),
                db,
                None,
                ("admin", "test-admin"),
            )
            product = db.get(models.Product, 1)
            product.price = "99.00"
            db.commit()

            detail = main.get_admin_order(created.id, db, "test-admin")
            self.assertEqual(detail.client_name, "Айжан")
            self.assertEqual(detail.total_quantity, 5)
            self.assertEqual(detail.total_amount, 40.75)
            self.assertEqual(detail.items[0].price, 12.50)

            updated = main.update_admin_order_status(
                created.id,
                schemas.OrderStatusUpdate(status="processing"),
                db,
                "test-admin",
            )
            self.assertEqual(updated.status, "processing")

            page = main.list_admin_orders(None, None, 1, 0, db, "test-admin")
            self.assertEqual(page.total_count, 2)
            self.assertEqual(page.items[0].id, newer.id)
            older_page = main.list_admin_orders(None, None, 1, 1, db, "test-admin")
            self.assertEqual(older_page.items[0].id, created.id)
            by_name = main.list_admin_orders("АЙЖАН", None, 25, 0, db, "test-admin")
            self.assertEqual(by_name.total_count, 1)
            self.assertEqual(by_name.items[0].id, created.id)
            self.assertEqual(page.items[0].total_amount, 40.75)
            self.assertEqual(page.items[0].item_count, 5)

            by_phone = main.list_admin_orders("555123", None, 25, 0, db, "test-admin")
            self.assertEqual(by_phone.total_count, 1)
            by_number = main.list_admin_orders(str(created.id), None, 25, 0, db, "test-admin")
            self.assertEqual(by_number.total_count, 1)
            counts = main.admin_order_counts(db, "test-admin")
            self.assertEqual(counts.new_count, 1)

            with patch("app.main.generate_order_pdf", wraps=main.generate_order_pdf) as generate:
                first_pdf = main.get_admin_order_pdf(created.id, db, "test-admin")
                second_pdf = main.get_admin_order_pdf(created.id, db, "test-admin")
                self.assertEqual(first_pdf.path, second_pdf.path)
                generate.assert_not_called()

        with self.Session() as reopened_db:
            reopened_order = reopened_db.get(models.Order, created.id)
            self.assertEqual(reopened_order.status, "processing")

    def test_admin_order_routes_require_admin_dependency(self):
        protected_paths = {
            "/admin/orders", "/admin/orders/counts", "/admin/orders/{order_id}",
            "/admin/orders/{order_id}/status", "/admin/orders/{order_id}/pdf",
            "/admin/orders/{order_id}/send-email",
            "/admin/clients", "/admin/clients/{client_id}", "/admin/clients/{client_id}/orders",
        }
        routes = {route.path: route for route in main.app.routes if route.path in protected_paths}
        self.assertEqual(set(routes), protected_paths)
        for route in routes.values():
            dependencies = [dependency.call for dependency in route.dependant.dependencies]
            self.assertIn(require_admin, dependencies)

    def test_missing_product_and_invalid_order_are_rejected(self):
        with self.assertRaises(Exception):
            schemas.OrderIn(client_name=" ", phone="+996 555 123 456", items=[])
        with self.assertRaises(Exception):
            schemas.OrderIn(
                client_name="Имя",
                phone="не телефон",
                items=[schemas.OrderItemIn(product_id=1, quantity=0)],
            )
        with self.Session() as db:
            request = self.make_request(items=[schemas.OrderItemIn(product_id=999, quantity=1)])
            with self.assertRaises(HTTPException) as error:
                main.create_order(request, db, "missing-product-key", ("admin", "test-admin"))
            self.assertEqual(error.exception.status_code, 400)
        self.assertEqual(self.order_count(), 0)

    def test_client_auth_is_hashed_scoped_and_role_protected(self):
        with patch.dict(os.environ, {
            "ADMIN_USERNAME": "admin",
            "ADMIN_PASSWORD_HASH": main.hash_password("admin-password"),
            "ADMIN_TOKEN_SECRET": "test-secret-that-is-longer-than-32-bytes",
        }), self.Session() as db:
            client = main.create_client(schemas.ClientCreate(
                name="Айжан", phone="+996 555 123 456", address="Бишкек"
            ), db, "test-admin")
            saved = db.get(models.Client, client.id)
            self.assertNotEqual(saved.password_hash, client.phone)
            logged_in = main.client_login(schemas.ClientLoginIn(
                phone="996555123456", password="996555123456"
            ), db)
            credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials=logged_in.access_token)
            self.assertEqual(main.require_client(credentials), client.id)
            with self.assertRaises(HTTPException) as error:
                require_admin(credentials)
            self.assertEqual(error.exception.status_code, 401)
            self.assertEqual(main.list_clients("АЙЖАН", db, "test-admin")[0].id, client.id)
            with self.assertRaises(HTTPException) as duplicate:
                main.create_client(schemas.ClientCreate(
                    name="Дубликат", phone="996 (555) 123-456", address="Бишкек"
                ), db, "test-admin")
            self.assertEqual(duplicate.exception.status_code, 409)
            second = main.create_client(schemas.ClientCreate(
                name="Бакыт", phone="+996 700 111 222", address="Ош"
            ), db, "test-admin")
            with patch("app.main.send_order_email"):
                main.create_order(self.make_request(), db, "client-order-key", ("client", client.id))
            self.assertEqual(len(main.client_orders(client.id, db)), 1)
            self.assertEqual(main.client_orders(second.id, db), [])
            self.assertEqual(len(main.list_admin_client_orders(client.id, db, "test-admin")), 1)
            self.assertEqual(main.list_admin_client_orders(second.id, db, "test-admin"), [])
            with self.assertRaises(HTTPException) as has_history:
                main.delete_client(client.id, db, "test-admin")
            self.assertEqual(has_history.exception.status_code, 409)
            main.delete_client(second.id, db, "test-admin")
            self.assertIsNotNone(db.get(models.Client, second.id).deleted_at)
            self.assertIsNone(db.get(models.Client, client.id).deleted_at)

    def test_product_delete_blocks_active_orders_and_preserves_closed_history(self):
        with self.Session() as db, patch("app.main.send_order_email"):
            order = main.create_order(self.make_request(items=[
                schemas.OrderItemIn(product_id=1, quantity=2),
            ]), db, "stock-delete-key", ("admin", "test-admin"))
            self.assertEqual(db.get(models.Product, 1).stock_quantity, 98)
            with self.assertRaises(HTTPException) as blocked:
                main.delete_product(1, db, "test-admin")
            self.assertEqual(blocked.exception.status_code, 409)
            saved = db.get(models.Order, order.id)
            saved.status = "completed"
            db.commit()
            main.delete_product(1, db, "test-admin")
            self.assertIsNotNone(db.get(models.Product, 1).deleted_at)
            self.assertEqual(saved.items[0].product_name, "Гайка М8")
            self.assertEqual(saved.items[0].price, 12.50)

    def test_pdf_contains_cyrillic_font_and_spans_multiple_a4_pages(self):
        order = models.Order(
            id=123,
            shop_name="Айжан",
            phone="+996 555 123 456",
            comment="Примечание",
            created_at=datetime(2026, 12, 2, 14, 30),
        )
        order.items = [models.OrderItem(
            product_id=index,
            quantity=2,
            product_name=f"Гайка М8 № {index}",
            price="12.50",
        ) for index in range(1, 121)]
        pdf_data = generate_order_pdf(order)
        self.assertTrue(pdf_data.startswith(b"%PDF-"))
        self.assertIn(b"/FontFile2", pdf_data)
        self.assertIn(b"/ToUnicode", pdf_data)
        self.assertIn(b"/MediaBox", pdf_data)
        match = re.search(rb"/Count\s+(\d+)", pdf_data)
        self.assertIsNotNone(match)
        self.assertGreater(int(match.group(1)), 1)

    def test_email_has_order_subject_and_pdf_attachment(self):
        order = models.Order(
            id=123,
            shop_name="Айжан",
            phone="+996 555 123 456",
            comment="",
            created_at=datetime(2026, 12, 2, 14, 30),
        )
        order.items = [models.OrderItem(
            product_id=1, quantity=1, product_name="Гайка М8", price="12.50"
        )]
        sent_messages = []

        class FakeSMTP:
            def __init__(self, *_args, **_kwargs):
                pass

            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def ehlo(self):
                pass

            def send_message(self, message):
                sent_messages.append(message)

        smtp_settings = {
            "SMTP_HOST": "smtp.example.test",
            "SMTP_PORT": "25",
            "SMTP_USERNAME": "",
            "SMTP_PASSWORD": "",
            "SMTP_FROM": "orders@example.test",
            "ADMIN_EMAIL": "admin@example.test",
            "SMTP_USE_TLS": "false",
            "SMTP_USE_SSL": "false",
        }
        with patch.dict(os.environ, smtp_settings), patch(
            "app.order_delivery.smtplib.SMTP", FakeSMTP
        ):
            send_order_email(order, b"%PDF-test")

        self.assertEqual(len(sent_messages), 1)
        message = sent_messages[0]
        self.assertIn("000123", message["Subject"])
        self.assertEqual(message["To"], "admin@example.test")
        attachment = list(message.iter_attachments())[0]
        self.assertEqual(attachment.get_filename(), "order_000123.pdf")
        self.assertEqual(attachment.get_content_type(), "application/pdf")
        self.assertEqual(attachment.get_payload(decode=True), b"%PDF-test")

    def test_existing_database_gets_only_new_order_columns(self):
        old_path = Path(self.temp_dir.name) / "legacy.db"
        old_engine = create_engine(f"sqlite:///{old_path}")
        with old_engine.begin() as connection:
            connection.execute(text(
                "CREATE TABLE orders (id INTEGER PRIMARY KEY, shop_name VARCHAR(200) NOT NULL, "
                "phone VARCHAR(50) NOT NULL, comment TEXT NOT NULL, status VARCHAR(20) NOT NULL, "
                "created_at DATETIME NOT NULL)"
            ))
            connection.execute(text(
                "INSERT INTO orders VALUES (1, 'Магазин', '+996 555 123 456', '', 'done', '2026-12-02 10:00:00')"
            ))
        main.migrate_order_schema(old_engine)
        columns = {column["name"] for column in inspect(old_engine).get_columns("orders")}
        self.assertTrue({
            "idempotency_key", "request_hash", "email_sent", "client_name_search",
            "phone_search", "pdf_path",
        }.issubset(columns))
        with old_engine.connect() as connection:
            self.assertEqual(connection.execute(text("SELECT shop_name FROM orders WHERE id=1")).scalar(), "Магазин")
            self.assertEqual(connection.execute(text("SELECT status FROM orders WHERE id=1")).scalar(), "completed")
            self.assertEqual(connection.execute(text("SELECT client_name_search FROM orders WHERE id=1")).scalar(), "магазин")
        old_engine.dispose()


if __name__ == "__main__":
    unittest.main()
