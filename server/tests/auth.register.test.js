
import 'dotenv/config';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import bcrypt from 'bcrypt';

import app from '../src/app.js';
import { prisma } from '../src/config/database.js';

const uniqueId = randomUUID();

const successEmail = `register-${uniqueId}@example.com`;
const duplicateEmail = `duplicate-${uniqueId}@example.com`;

const endpoint = '/api/v1/auth/register';

after(async () => {
    // Remove only the records created by this test suite.
    await prisma.user.deleteMany({
        where: {
            email: {
                in: [successEmail, duplicateEmail]
            }
        }
    });

    await prisma.$disconnect();
});

test('registers a user successfully and does not expose passwordHash', async () => {
    const password = 'StrongPass123!';

    const response = await request(app)
        .post(endpoint)
        .send({
            name: 'Test User',
            email: successEmail.toUpperCase(),
            password
        })
        .expect(201);

    assert.equal(response.body.success, true);
    assert.equal(response.body.message, 'User registered successfully');

    const user = response.body.data.user;

    assert.equal(user.name, 'Test User');
    assert.equal(user.email, successEmail);
    assert.ok(user.id);
    assert.ok(user.createdAt);
    assert.ok(user.updatedAt);

    assert.equal('passwordHash' in user, false);
    assert.equal('password' in user, false);

    // Verify that the database stores a bcrypt hash.
    const savedUser = await prisma.user.findUnique({
        where: { email: successEmail }
    });

    assert.ok(savedUser);
    assert.notEqual(savedUser.passwordHash, password);
    assert.equal(
        await bcrypt.compare(password, savedUser.passwordHash),
        true
    );
});

test('rejects an invalid email address', async () => {
    const response = await request(app)
        .post(endpoint)
        .send({
            name: 'Invalid User',
            email: 'not-an-email',
            password: 'StrongPass123!'
        })
        .expect(400);

    assert.equal(response.body.success, false);
    assert.equal(response.body.message, 'Validation failed');

    assert.ok(
        response.body.errors.some(error => error.field === 'email')
    );
});

test('rejects a password shorter than 8 characters', async () => {
    const response = await request(app)
        .post(endpoint)
        .send({
            name: 'Weak Password User',
            email: 'weak-password@example.com',
            password: '123'
        })
        .expect(400);

    assert.equal(response.body.success, false);
    assert.equal(response.body.message, 'Validation failed');

    assert.ok(
        response.body.errors.some(error => error.field === 'password')
    );
});

test('rejects registration when the email already exists', async () => {
    const user = {
        name: 'Duplicate User',
        email: duplicateEmail,
        password: 'StrongPass123!'
    };

    await request(app)
        .post(endpoint)
        .send(user)
        .expect(201);

    const response = await request(app)
        .post(endpoint)
        .send(user)
        .expect(409);

    assert.equal(response.body.success, false);
    assert.equal(
        response.body.message,
        'An account with this email already exists'
    );
});
